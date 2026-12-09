#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Install or check the Parallax Clock AI backend.

  install_backend.py status  [--model NAME]   print the backend state as JSON
  install_backend.py install [--model NAME]   set up everything, printing JSON progress lines

Creates a private virtual environment with the packages in requirements.txt,
downloads the model (verified against its SHA-256) and installs the clock
fonts. Uses only the standard library, so any system Python 3.10+ works.
"""

import argparse
import hashlib
import json
import os
import platform
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
REGISTRY = HERE / 'models.json'
REQUIREMENTS = HERE / 'requirements.txt'
FONT_SOURCE = HERE.parent / 'fonts'
# Font file, family, and its license file in FONT_SOURCE.
FONTS = [
    ('Antonio-VariableFont_wght.ttf', 'Antonio', 'OFL.txt'),
    ('DancingScript-VariableFont_wght.ttf', 'Dancing Script', 'DancingScript-OFL.txt'),
    ('Orbitron-VariableFont_wght.ttf', 'Orbitron', 'Orbitron-OFL.txt'),
]
CHUNK = 1 << 20


def user_data_home():
    return Path(os.environ.get('XDG_DATA_HOME') or Path.home() / '.local' / 'share')


# Shared with src/lib/paths.ts.
DATA_DIR = user_data_home() / 'parallax-clock'
VENV_DIR = DATA_DIR / 'venv'
MODELS_DIR = DATA_DIR / 'models'
FONTS_DIR = user_data_home() / 'fonts' / 'parallax-clock'


class InstallError(Exception):
    pass


def emit(event, **fields):
    print(json.dumps({'event': event, **fields}), flush=True)


def load_registry():
    return json.loads(REGISTRY.read_text())


def model_spec(name):
    models = load_registry()['models']
    if name not in models:
        raise InstallError(f'unknown model {name!r}; known: {", ".join(models)}')
    return models[name]


def venv_python():
    return VENV_DIR / 'bin' / 'python3'


def packages_ready():
    python = venv_python()
    if not python.exists():
        return False
    check = subprocess.run([str(python), '-c', 'import numpy, onnxruntime, PIL'], capture_output=True)
    return check.returncode == 0


def sha256(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as file:
        while chunk := file.read(CHUNK):
            digest.update(chunk)
    return digest.hexdigest()


def model_ready(spec, verify):
    path = MODELS_DIR / spec['file']
    if not path.is_file() or path.stat().st_size != spec['size']:
        return False
    return not verify or sha256(path) == spec['sha256']


def font_installed(file, family):
    if (FONTS_DIR / file).is_file():
        return True
    if shutil.which('fc-list'):
        listed = subprocess.run(['fc-list', f':family={family}', 'family'], capture_output=True, text=True)
        return bool(listed.stdout.strip())
    return False


def missing_fonts():
    return [font for font in FONTS if not font_installed(font[0], font[1])]


def status(args):
    spec = model_spec(args.model)
    venv = venv_python().exists()
    packages = venv and packages_ready()
    model = model_ready(spec, verify=False)
    if not venv:
        problem = 'Not installed'
    elif not packages:
        problem = 'Python packages missing'
    elif not model:
        problem = 'Model not downloaded'
    else:
        problem = None
    print(json.dumps({
        'ready': problem is None,
        'problem': problem,
        'python': platform.python_version(),
        'venv': venv,
        'packages': packages,
        'model': {
            'name': args.model,
            'label': spec['label'],
            'license': spec['license'],
            'installed': model,
        },
        'font': not missing_fonts(),
    }))


def create_venv():
    emit('step', message='Creating the Python environment')
    if venv_python().exists():
        return
    created = subprocess.run([sys.executable, '-m', 'venv', str(VENV_DIR)], capture_output=True, text=True)
    if created.returncode != 0:
        shutil.rmtree(VENV_DIR, ignore_errors=True)
        hint = ''
        if 'ensurepip' in created.stderr:
            hint = ' Install the python3-venv package (on Ubuntu: sudo apt install python3-venv).'
        raise InstallError(f'could not create {VENV_DIR}.{hint}')


def install_packages():
    emit('step', message='Installing Python packages (about 60 MB)')
    installed = subprocess.run([
        str(venv_python()), '-m', 'pip', 'install',
        '--disable-pip-version-check', '--no-input', '--quiet', '--progress-bar', 'off',
        '--upgrade', '-r', str(REQUIREMENTS),
    ])
    if installed.returncode != 0:
        raise InstallError('pip could not install the Python packages')


def download_model(spec):
    if model_ready(spec, verify=True):
        emit('step', message='Model already downloaded')
        return
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    target = MODELS_DIR / spec['file']
    partial = target.with_name(target.name + '.part')
    errors = []
    for url in spec['urls']:
        try:
            download(url, partial, spec)
            os.replace(partial, target)
            return
        except (OSError, InstallError) as error:  # URLError is an OSError.
            errors.append(f'{url}: {error}')
            partial.unlink(missing_ok=True)
    raise InstallError('could not download the model. ' + ' '.join(errors))


def download(url, path, spec):
    request = urllib.request.Request(url, headers={'User-Agent': 'parallax-clock-installer'})
    digest = hashlib.sha256()
    done = 0
    reported = -1
    with urllib.request.urlopen(request, timeout=30) as response, open(path, 'wb') as file:
        total = int(response.headers.get('Content-Length') or spec['size'])
        while chunk := response.read(CHUNK):
            file.write(chunk)
            digest.update(chunk)
            done += len(chunk)
            percent = done * 100 // total
            if percent != reported:
                reported = percent
                emit('progress', message='Downloading the model', fraction=min(done / total, 1.0))
    if digest.hexdigest() != spec['sha256']:
        raise InstallError('checksum mismatch')


def install_fonts():
    missing = missing_fonts()
    if not missing:
        return
    emit('step', message='Installing the clock fonts')
    FONTS_DIR.mkdir(parents=True, exist_ok=True)
    for file, family, license_file in missing:
        shutil.copy2(FONT_SOURCE / file, FONTS_DIR / file)
        shutil.copy2(FONT_SOURCE / license_file, FONTS_DIR / f"{family.replace(' ', '')}-OFL.txt")
    if shutil.which('fc-cache'):
        subprocess.run(['fc-cache', str(FONTS_DIR)], capture_output=True)


def install(args):
    spec = model_spec(args.model)
    create_venv()
    install_packages()
    download_model(spec)
    install_fonts()
    emit('done')


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    parser.add_argument('command', choices=['status', 'install'])
    parser.add_argument('--model', default=load_registry()['default'])
    args = parser.parse_args(argv)
    try:
        status(args) if args.command == 'status' else install(args)
    except InstallError as error:
        emit('error', message=str(error))
        sys.exit(1)


if __name__ == '__main__':
    main()
