declare interface Window {
  preload?: typeof import('./preload/index');
}

/** uTools 的 Electron 仍在 DOM File 上暴露 path（preload 里 webUtils 不可用） */
interface File {
  path: string;
}

type DeepPartial<T> = {
  [P in keyof T]?: DeepPartial<T[P]>;
};

interface TinypngConfig {
  list: TinypngConfig.List[];
}

declare namespace TinypngConfig {
  export interface List {
    /** 时间戳 */
    date: number;
    tempdir: string;
    images: List.Image[];
    /** 批次目标格式 mime；undefined 保持原格式（转换入口预设，主入口由空态选择/会话继承决定） */
    convert?: string;
  }

  export namespace List {
    export interface Image {
      name: string;
      path: string;
      size: number;
      compress: {
        /** 产物落盘路径，开始压缩时按目标格式分配（转换可能改扩展名） */
        path?: string;
        size?: number;
        /** 产物实际格式 mime（转换后与原格式不同） */
        type?: string;
        /** 压缩进度 0 - 1 */
        progress: number;
        /** 已取消 */
        canceled?: boolean;
        /** 已执行过覆盖原图（原文件已处理，禁止重复覆盖） */
        replaced?: boolean;
        error?: boolean;
        msg?: string;
      };
    }
  }
}
