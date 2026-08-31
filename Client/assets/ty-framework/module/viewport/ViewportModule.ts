import {screen, sys, view} from "cc";
import {Module} from "../Module";

export enum ViewportOrientation {
    Portrait = "portrait",
    Landscape = "landscape",
    Square = "square",
}

/** 描述当前可用布局宽度，不判断具体设备型号。 */
export enum ViewportSizeClass {
    Compact = "compact",
    Regular = "regular",
    Expanded = "expanded",
}

export interface IViewportRect {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

export interface IViewportInsets {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
}

export interface IViewportSnapshot {
    readonly visibleRect: IViewportRect;
    readonly safeRect: IViewportRect;
    readonly safeInsets: IViewportInsets;
    readonly orientation: ViewportOrientation;
    readonly sizeClass: ViewportSizeClass;
    readonly aspectRatio: number;
    readonly revision: number;
}

export type ViewportChangedCallback = (snapshot: IViewportSnapshot) => void;

interface IViewportListener {
    readonly callback: ViewportChangedCallback;
    readonly target?: object;
}

const COMPACT_MAX_WIDTH = 600;
const REGULAR_MAX_WIDTH = 960;
const CHANGE_EPSILON = 0.01;
const EMPTY_RECT: IViewportRect = Object.freeze({x: 0, y: 0, width: 0, height: 0});
const EMPTY_INSETS: IViewportInsets = Object.freeze({left: 0, right: 0, top: 0, bottom: 0});
const EMPTY_SNAPSHOT: IViewportSnapshot = Object.freeze({
    visibleRect: EMPTY_RECT,
    safeRect: EMPTY_RECT,
    safeInsets: EMPTY_INSETS,
    orientation: ViewportOrientation.Square,
    sizeClass: ViewportSizeClass.Compact,
    aspectRatio: 0,
    revision: 0,
});

/**
 * 平台无关的屏幕环境模块。
 *
 * 具体 UI 布局仍由 Scene/Prefab 中的 SafeArea、Widget 和响应式容器声明；
 * 本模块只提供统一快照和变化通知。
 */
export class ViewportModule extends Module {
    private _snapshot: IViewportSnapshot = EMPTY_SNAPSHOT;
    private _listeners: IViewportListener[] = [];
    private _created = false;

    get snapshot(): IViewportSnapshot {
        return this._snapshot;
    }

    override onCreate(): void {
        if (this._created) {
            return;
        }
        this._created = true;
        screen.on("window-resize", this.onViewportChanged, this);
        screen.on("orientation-change", this.onViewportChanged, this);
        view.on("design-resolution-changed", this.onViewportChanged, this);
        this.refresh(true);
    }

    override onDestroy(): void {
        if (!this._created) {
            return;
        }
        screen.off("window-resize", this.onViewportChanged, this);
        screen.off("orientation-change", this.onViewportChanged, this);
        view.off("design-resolution-changed", this.onViewportChanged, this);
        this._listeners.length = 0;
        this._created = false;
    }

    /** 立即重新读取设计分辨率坐标系中的可视区与安全区。 */
    refresh(forceNotify = false): boolean {
        const next = this.createSnapshot(this._snapshot.revision + 1);
        if (!forceNotify && this.isSameSnapshot(this._snapshot, next)) {
            return false;
        }
        this._snapshot = next;
        this.notifyChanged();
        return true;
    }

    onChanged(callback: ViewportChangedCallback, target?: object): void {
        const exists = this._listeners.some((listener) => {
            return listener.callback === callback && listener.target === target;
        });
        if (!exists) {
            this._listeners.push({callback, target});
        }
    }

    offChanged(callback: ViewportChangedCallback, target?: object): void {
        for (let i = this._listeners.length - 1; i >= 0; i--) {
            const listener = this._listeners[i];
            if (listener.callback === callback && listener.target === target) {
                this._listeners.splice(i, 1);
            }
        }
    }

    /** 在可视区或安全区内返回居中的最大内容区域。 */
    getConstrainedRect(maxWidth = 0, maxHeight = 0, useSafeArea = true): IViewportRect {
        const source = useSafeArea ? this._snapshot.safeRect : this._snapshot.visibleRect;
        const width = maxWidth > 0 ? Math.min(source.width, maxWidth) : source.width;
        const height = maxHeight > 0 ? Math.min(source.height, maxHeight) : source.height;
        return Object.freeze({
            x: source.x + (source.width - width) * 0.5,
            y: source.y + (source.height - height) * 0.5,
            width,
            height,
        });
    }

    private onViewportChanged(): void {
        this.refresh();
    }

    private createSnapshot(revision: number): IViewportSnapshot {
        const visibleOrigin = view.getVisibleOrigin();
        const visibleSize = view.getVisibleSize();
        const visibleRect = this.freezeRect(visibleOrigin.x, visibleOrigin.y, visibleSize.width, visibleSize.height);
        const cocosSafeRect = sys.getSafeAreaRect();
        const safeLeft = Math.max(visibleRect.x, cocosSafeRect.x);
        const safeBottom = Math.max(visibleRect.y, cocosSafeRect.y);
        const safeRight = Math.min(visibleRect.x + visibleRect.width, cocosSafeRect.x + cocosSafeRect.width);
        const safeTop = Math.min(visibleRect.y + visibleRect.height, cocosSafeRect.y + cocosSafeRect.height);
        const safeRect = this.freezeRect(
            safeLeft,
            safeBottom,
            Math.max(0, safeRight - safeLeft),
            Math.max(0, safeTop - safeBottom),
        );
        const safeInsets = Object.freeze({
            left: safeRect.x - visibleRect.x,
            right: visibleRect.x + visibleRect.width - safeRect.x - safeRect.width,
            top: visibleRect.y + visibleRect.height - safeRect.y - safeRect.height,
            bottom: safeRect.y - visibleRect.y,
        });
        const orientation = this.getOrientation(visibleRect.width, visibleRect.height);
        const aspectRatio = visibleRect.height > 0 ? visibleRect.width / visibleRect.height : 0;

        return Object.freeze({
            visibleRect,
            safeRect,
            safeInsets,
            orientation,
            sizeClass: this.getSizeClass(safeRect.width),
            aspectRatio,
            revision,
        });
    }

    private freezeRect(x: number, y: number, width: number, height: number): IViewportRect {
        return Object.freeze({x, y, width, height});
    }

    private getOrientation(width: number, height: number): ViewportOrientation {
        if (Math.abs(width - height) <= CHANGE_EPSILON) {
            return ViewportOrientation.Square;
        }
        return width > height ? ViewportOrientation.Landscape : ViewportOrientation.Portrait;
    }

    private getSizeClass(width: number): ViewportSizeClass {
        if (width < COMPACT_MAX_WIDTH) {
            return ViewportSizeClass.Compact;
        }
        if (width < REGULAR_MAX_WIDTH) {
            return ViewportSizeClass.Regular;
        }
        return ViewportSizeClass.Expanded;
    }

    private isSameSnapshot(a: IViewportSnapshot, b: IViewportSnapshot): boolean {
        return this.isSameRect(a.visibleRect, b.visibleRect)
            && this.isSameRect(a.safeRect, b.safeRect)
            && a.orientation === b.orientation
            && a.sizeClass === b.sizeClass;
    }

    private isSameRect(a: IViewportRect, b: IViewportRect): boolean {
        return Math.abs(a.x - b.x) <= CHANGE_EPSILON
            && Math.abs(a.y - b.y) <= CHANGE_EPSILON
            && Math.abs(a.width - b.width) <= CHANGE_EPSILON
            && Math.abs(a.height - b.height) <= CHANGE_EPSILON;
    }

    private notifyChanged(): void {
        const listeners = this._listeners.slice();
        listeners.forEach((listener) => {
            if (this._listeners.indexOf(listener) < 0) {
                return;
            }
            try {
                listener.callback.call(listener.target, this._snapshot);
            } catch (error) {
                console.error("[ViewportModule] Viewport listener failed", error);
            }
        });
    }
}
