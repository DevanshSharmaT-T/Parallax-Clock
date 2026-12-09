import Cairo from 'cairo';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';
import St from 'gi://St';

export type Rgb = [number, number, number];

/** A laid-out piece of text, measured before it is placed. */
export interface Block {
    layout: Pango.Layout;
    /** Logical size: what the text advances, including line spacing. */
    width: number;
    height: number;
    /** The painted glyphs, relative to the layout's top-left corner. */
    ink: {x: number; y: number; width: number; height: number};
}

export interface TextOptions {
    /** Font size in pixels. */
    size: number;
    /** Weight that replaces the font's own. */
    weight?: number;
    /** Weight used only when the font sets none. */
    defaultWeight?: number;
    /** Extra space between letters, in em. */
    spacing?: number;
    /** Treat the text as Pango markup instead of plain text; its colors are ignored. */
    markup?: boolean;
    align?: Pango.Alignment;
}

/** A block placed on the canvas: its layout's top-left corner is at x, y. */
export interface PlacedText {
    block: Block;
    x: number;
    y: number;
    color: Rgb;
    alpha?: number;
    /** Opacity at the bottom of the glyphs, against 1 at their top; 1 means no fade. */
    fade?: number;
    /** Turns the text a quarter left, to read from bottom to top; x, y is then its top-left. */
    rotate?: boolean;
    /** Cuts the text out of what is painted below it instead of painting it; color is unused. */
    knockout?: boolean;
}

export interface PlacedLine {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    width: number;
    color: Rgb;
    alpha?: number;
}

export interface Scene {
    width: number;
    height: number;
    texts: PlacedText[];
    lines?: PlacedLine[];
    /** Draws shapes, before the lines and texts. */
    paint?: (cr: CairoContext) => void;
}

/** The parts of a GJS cairo context the faces use; its types declare none. */
export interface CairoContext {
    save(): void;
    restore(): void;
    translate(x: number, y: number): void;
    rotate(angle: number): void;
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    closePath(): void;
    newSubPath(): void;
    rectangle(x: number, y: number, width: number, height: number): void;
    arc(x: number, y: number, radius: number, angle1: number, angle2: number): void;
    setSource(pattern: unknown): void;
    setSourceRGBA(red: number, green: number, blue: number, alpha: number): void;
    setLineWidth(width: number): void;
    setLineCap(cap: number): void;
    setLineJoin(join: number): void;
    setOperator(operator: number): void;
    stroke(): void;
    fill(): void;
    $dispose(): void;
}

/**
 * Text drawn with Cairo, for faces that need what St labels cannot do:
 * fades, rotated text and lines laid out against the glyph shapes.
 */
export class Canvas {
    readonly actor = new St.DrawingArea({style_class: 'parallax-clock-time'});
    // Measures with the same font map that paints, so sizes match.
    private readonly _context = PangoCairo.font_map_get_default().create_context();
    private _scene: Scene = {width: 0, height: 0, texts: []};

    constructor() {
        this.actor.connect('repaint', () => this._paint());
    }

    text(text: string, font: Pango.FontDescription, options: TextOptions): Block {
        const layout = Pango.Layout.new(this._context);
        const desc = font.copy() ?? new Pango.FontDescription();
        desc.set_absolute_size(options.size * Pango.SCALE);
        if (options.weight !== undefined)
            desc.set_weight(options.weight);
        else if (options.defaultWeight !== undefined && !(desc.get_set_fields() & Pango.FontMask.WEIGHT))
            desc.set_weight(options.defaultWeight);
        layout.set_font_description(desc);
        layout.set_alignment(options.align ?? Pango.Alignment.LEFT);
        if (options.markup)
            layout.set_markup(text, -1);
        else
            layout.set_text(text, -1);
        if (options.spacing) {
            const attrs = layout.get_attributes() ?? new Pango.AttrList();
            attrs.insert(Pango.attr_letter_spacing_new(Math.round(options.spacing * options.size * Pango.SCALE)));
            layout.set_attributes(attrs);
        }
        const [ink, logical] = layout.get_pixel_extents();
        return {
            layout,
            width: logical?.width ?? 0,
            height: logical?.height ?? 0,
            ink: {x: ink?.x ?? 0, y: ink?.y ?? 0, width: ink?.width ?? 0, height: ink?.height ?? 0},
        };
    }

    show(scene: Scene) {
        this._scene = scene;
        this.actor.set_size(Math.ceil(scene.width), Math.ceil(scene.height));
        this.actor.queue_repaint();
    }

    private _paint() {
        const cr = this.actor.get_context() as unknown as CairoContext;
        if (this._scene.paint) {
            cr.save();
            this._scene.paint(cr);
            cr.restore();
        }
        for (const line of this._scene.lines ?? []) {
            cr.setSourceRGBA(...line.color, line.alpha ?? 1);
            cr.setLineWidth(line.width);
            cr.setLineCap(Cairo.LineCap.BUTT);
            cr.moveTo(line.x1, line.y1);
            cr.lineTo(line.x2, line.y2);
            cr.stroke();
        }
        for (const text of this._scene.texts) {
            const {block, color} = text;
            const alpha = text.alpha ?? 1;
            cr.save();
            if (text.rotate) {
                cr.translate(text.x, text.y + block.width);
                cr.rotate(-Math.PI / 2);
            } else {
                cr.translate(text.x, text.y);
            }
            if (text.knockout) {
                cr.setOperator(Cairo.Operator.DEST_OUT);
                cr.setSourceRGBA(0, 0, 0, alpha);
            } else if (text.fade !== undefined && text.fade < 1) {
                const {y, height} = block.ink;
                const gradient = new Cairo.LinearGradient(0, y, 0, y + height);
                gradient.addColorStopRGBA(0, ...color, alpha);
                gradient.addColorStopRGBA(1, ...color, alpha * text.fade);
                cr.setSource(gradient);
            } else {
                cr.setSourceRGBA(...color, alpha);
            }
            // Filled outlines rather than show_layout(): the text then gets
            // grayscale antialiasing, where subpixel color fringes would show
            // on a transparent surface. Markup colors are not drawn.
            cr.moveTo(0, 0);
            PangoCairo.update_layout(cr as unknown as never, block.layout);
            PangoCairo.layout_path(cr as unknown as never, block.layout);
            cr.fill();
            cr.restore();
        }
        cr.$dispose();
    }
}

/** A text in a column: placed below the one before, `gap` pixels under its glyphs. */
export type ColumnItem = Omit<PlacedText, 'x' | 'y'> & {gap?: number};

/**
 * Places texts top to bottom by their glyphs rather than their line boxes, so
 * the gaps stay even whatever the font's line spacing, and lines them up
 * with each other. The column starts at x, y.
 */
export function column(items: ColumnItem[], align: Pango.Alignment, x = 0, y = 0): Scene {
    const width = Math.max(0, ...items.map(item => item.block.ink.width));
    const texts: PlacedText[] = [];
    let bottom = y;
    items.forEach(({gap, ...item}, index) => {
        const {ink} = item.block;
        if (index > 0)
            bottom += gap ?? 0;
        texts.push({...item, x: x + alignOffset(align, width, ink.width) - ink.x, y: bottom - ink.y});
        bottom += ink.height;
    });
    return {width, height: bottom - y, texts};
}

/** Where something `size` wide starts inside `space`. */
export function alignOffset(align: Pango.Alignment, space: number, size: number): number {
    switch (align) {
    case Pango.Alignment.LEFT:
        return 0;
    case Pango.Alignment.RIGHT:
        return space - size;
    default:
        return (space - size) / 2;
    }
}

/** Components from 0 to 1 of a '#rrggbb' color. */
export function parseColor(color: string): Rgb {
    const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
    return match ? [1, 2, 3].map(i => parseInt(match[i], 16) / 255) as Rgb : [1, 1, 1];
}

/** Escapes text for Pango markup. */
export function escape(text: string): string {
    return GLib.markup_escape_text(text, -1);
}
