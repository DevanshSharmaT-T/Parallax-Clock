import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {DepthClock} from './lib/depthClock.js';

export default class ParallaxClockExtension extends Extension {
    private _clock: DepthClock | null = null;

    override enable() {
        this._clock = new DepthClock(this.getSettings(), this.path);
    }

    override disable() {
        this._clock?.destroy();
        this._clock = null;
    }
}
