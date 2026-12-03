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
  }

  export namespace List {
    export interface Image {
      name: string;
      path: string;
      size: number;
      compress: {
        path: string;
        downloadUrl?: string;
        size?: number;
        /** 压缩进度 0 - 1 */
        progress: number;
        /** 已取消 */
        canceled?: boolean;
        error?: boolean;
        msg?: string;
      };
    }
  }
}

declare namespace TinypngApi {
  export namespace Upload {
    export interface Response {
      input: Response.Input;
      output: Response.Output;
    }
    export namespace Response {
      export interface Input {
        size: number;
        type: string;
      }
      export interface Output {
        height: number;
        ratio: number;
        size: number;
        type: string;
        url: string;
        width: number;
      }
    }
  }

  export interface Error {
    error: string;
    message: string;
  }
}
