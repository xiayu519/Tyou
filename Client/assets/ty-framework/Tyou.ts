import {find} from "cc";
import {ECSRootSystem} from "./core/ecs/ECSSystem";
import {AudioModule} from "./module/audio/AudioModule";
import {EventModule} from "./module/event/EventModule";
import {FSMModule} from "./module/fsm/FSMModule";
import {HttpModule} from "./module/http/HttpModule";
import {LocalizationModule} from "./module/localization/LocalizationModule";
import {ResourceModule} from "./module/loader/ResourceModule";
import {PoolModule} from "./module/pool/PoolModule";
import {SceneModule} from "./module/scene/SceneModule";
import {SdkModule} from "./module/sdk/SdkModule";
import {StorageModule} from "./module/storage/StorageModule";
import {TableModule} from "./module/table/TableModule";
import type {TableLoadProgress} from "./module/table/TableModule";
import {TimerModule} from "./module/timer/TimerModule";
import {UIModule} from "./module/ui/UIModule";
import {UpdateModule} from "./module/update/UpdateModule";
import {ViewportModule} from "./module/viewport/ViewportModule";
import {GameWorld} from "./module/world/GameWorld";
import {ecs} from "./core/ecs/ECS";

/** 框架版本号 */
export var version: string = "1.0.2";

class Tyou {
    res: ResourceModule = new ResourceModule();
    event: EventModule = new EventModule();
    timer: TimerModule = new TimerModule();
    fsm: FSMModule = new FSMModule();
    storage: StorageModule = new StorageModule();
    sdk: SdkModule = new SdkModule();
    http: HttpModule = new HttpModule();
    i18n: LocalizationModule = new LocalizationModule();
    ecs: ECSRootSystem = new ecs.RootSystem();
    //除非用到component里面的特性 只需要一个update话 没必要继承它
    update: UpdateModule = new UpdateModule();
    viewport: ViewportModule = new ViewportModule();
    pool: PoolModule;
    audio: AudioModule;
    scene: SceneModule;
    ui: UIModule;
    table: TableModule;
    game: GameWorld;


    //依赖其他模块的后加载 避免循环依赖
    public onLoad(): void {
        this.pool = new PoolModule();
        this.audio = new AudioModule();
        this.scene = new SceneModule();
        this.ui = new UIModule();
        this.table = new TableModule();
        const gameRoot = find("GameRoot");
        if (!gameRoot) {
            throw new Error('[Tyou] Missing required scene node: GameRoot');
        }
        this.game = gameRoot.addComponent(GameWorld);
    }

    public async onCreate() {
        this.pool.onCreate();
        await this.res.onCreate();
        this.audio.onCreate();
        this.scene.onCreate();
        this.storage.onCreate();
        this.sdk.onCreate();
        this.viewport.onCreate();
        await this.ui.onCreate();
    }

    public async loadTablesAsync(onProgress?: TableLoadProgress): Promise<boolean> {
        const loaded = await this.table.loadAsync(onProgress);
        if (!loaded) {
            return false;
        }

        this.i18n.reloadFromTable();
        return true;
    }

    public onUpdate(dt: number): void {
        this.timer.onUpdate(dt);
        this.pool.onUpdate(dt);
        this.fsm.onUpdate(dt);
        this.ui.onUpdate(dt);
        this.ecs.execute(dt);
        this.update.onUpdate(dt);
        this.audio.onUpdate(dt);
        this.res.onUpdate(dt);
    }

    public onDestroy(): void {
        this.ui.onDestroy();
        this.viewport.onDestroy();
        this.audio.onDestroy();
        this.scene.onDestroy();
        this.pool.onDestroy();
        this.table.onDestroy();
        this.http.onDestroy();
        this.sdk.onDestroy();
        this.storage.onDestroy();
        this.i18n.onDestroy();
        this.update.onDestroy();
        this.fsm.onDestroy();
        this.event.onDestroy();
        this.timer.onDestroy();
        this.res.onDestroy();
    }
}

declare global {
    var tyou: Tyou;
}

(function () {
    globalThis.tyou = new Tyou();
})();


