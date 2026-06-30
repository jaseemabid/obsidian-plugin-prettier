import {
  App,
  Editor,
  MarkdownView,
  Plugin,
  PluginSettingTab,
  Setting,
} from "obsidian";
import * as prettier from "prettier/standalone";
import type { Options, CursorOptions } from "prettier";
import * as markdownPlugin from "prettier/plugins/markdown";
import * as babelPlugin from "prettier/plugins/babel";
import * as htmlPlugin from "prettier/plugins/html";

interface CursorPosition {
  line: number;
  ch: number;
}

const positionToCursorOffset = (
  code: string,
  { line, ch }: CursorPosition,
): number => {
  return code.split("\n").reduce((pos, currLine, index) => {
    if (index < line) {
      return pos + currLine.length + 1;
    }

    if (index === line) {
      return pos + ch;
    }

    return pos;
  }, 0);
};

const cursorOffsetToPosition = (
  code: string,
  cursorOffset: number,
): CursorPosition => {
  const substring = code.slice(0, cursorOffset);
  const line = substring.split("\n").length - 1;
  const indexOfLastLine = substring.lastIndexOf("\n");

  return {
    line,
    ch: cursorOffset - indexOfLastLine - 1,
  };
};

class PrettierFormatSettingsTab extends PluginSettingTab {
  private readonly plugin: PrettierPlugin;

  constructor(app: App, plugin: PrettierPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  public override display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName("Format on save")
      .setDesc(
        "If enabled, format the current note when you save the file via hotkey",
      )
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.formatOnSave ?? false)
          .onChange((value) => {
            this.plugin.settings.formatOnSave = value;
            void this.plugin.saveData(this.plugin.settings);
          }),
      );

    new Setting(containerEl)
      .setName("Format code block")
      .setDesc("If enabled, format the code block (just support js, HTML)")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.formatCodeBlock ?? false)
          .onChange((value) => {
            this.plugin.settings.formatCodeBlock = value;
            void this.plugin.saveData(this.plugin.settings);
          }),
      );
  }
}

interface PrettierPluginSettings {
  formatOnSave?: boolean;
  formatCodeBlock?: boolean;
}

// There is a prettier bug where they add extra space after a list item
const fixListItemIndent = (text: string): string => {
  return text.replace(/^([ ]*)[-*][ ]+/gm, "$1- ");
};

// Internal Obsidian command registry — not part of the public API
interface AppCommands {
  commands?: Record<
    string,
    { checkCallback?: (checking: boolean) => boolean | undefined }
  >;
}

export default class PrettierPlugin extends Plugin {
  public override settings: PrettierPluginSettings = {};

  public override async onload(): Promise<void> {
    this.settings = {
      ...((await this.loadData()) as PrettierPluginSettings),
    };

    this.addCommand({
      id: "format-note",
      name: "Format the entire note",
      editorCallback: (editor: Editor) => {
        void this.format("all", editor);
      },
    });

    this.addCommand({
      id: "format-selection",
      name: "Format just the selection in the note",
      editorCallback: (editor: Editor) => {
        void this.format("selection", editor);
      },
    });

    this.addSettingTab(new PrettierFormatSettingsTab(this.app, this));

    // Patch Obsidian's internal "editor:save-file" checkCallback to run the
    // formatter after save, and restore it when the plugin unloads.
    const saveCommand = (this.app as unknown as { commands?: AppCommands })
      .commands?.commands?.["editor:save-file"];
    const originalSave = saveCommand?.checkCallback;

    if (!saveCommand || typeof originalSave !== "function") {
      return;
    }

    saveCommand.checkCallback = (checking: boolean) => {
      if (checking) {
        return originalSave(checking);
      }

      originalSave(checking);

      if (this.settings.formatOnSave) {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (view) {
          void this.format("all", view.editor);
        }
      }

      return undefined;
    };

    this.register(() => {
      saveCommand.checkCallback = originalSave;
    });
  }

  private getPrettierSettings = () => {
    // getConfig is an undocumented internal Obsidian API, not in the type definitions
    const vault = this.app.vault as unknown as {
      getConfig: (key: string) => unknown;
    };
    const tabWidth = (vault.getConfig("tabSize") as number | undefined) ?? 4;
    const useTabs = (vault.getConfig("useTab") as boolean | undefined) ?? true;
    const embeddedLanguageFormatting = this.settings.formatCodeBlock
      ? "auto"
      : "off";

    return { tabWidth, useTabs, embeddedLanguageFormatting };
  };

  private readonly formatAll = async (editor: Editor): Promise<void> => {
    const text = editor.getValue();
    const cursor = editor.getCursor();
    const position = positionToCursorOffset(text, cursor);

    const { formatted: rawFormatted, cursorOffset } =
      await prettier.formatWithCursor(text, {
        parser: "markdown",
        plugins: [markdownPlugin, babelPlugin, htmlPlugin],
        cursorOffset: position,
        ...this.getPrettierSettings(),
      } as CursorOptions);

    const formatted = fixListItemIndent(rawFormatted);

    if (formatted === text) {
      return;
    }

    const { left, top } = editor.getScrollInfo();
    editor.setValue(formatted);
    editor.setCursor(cursorOffsetToPosition(formatted, cursorOffset));
    editor.scrollTo(left, top);
  };

  private async formatSelection(editor: Editor): Promise<void> {
    const text = editor.getSelection();
    const formatted = fixListItemIndent(
      await prettier.format(text, {
        parser: "markdown",
        plugins: [markdownPlugin, babelPlugin, htmlPlugin],
        ...this.getPrettierSettings(),
      } as Options),
    );

    if (formatted === text) {
      return;
    }

    editor.replaceSelection(formatted);
  }

  private async format(
    type: "all" | "selection",
    editor: Editor,
  ): Promise<void> {
    const allowFormat = this.getFrontmatterValue("plugin-prettier", true);

    if (allowFormat === true) {
      if (type === "all") {
        await this.formatAll(editor);
      } else {
        await this.formatSelection(editor);
      }
    }
  }

  private getFrontmatterValue(key: string, defaultValue?: unknown): unknown {
    const file = this.app.workspace.getActiveFile();
    if (!file) return defaultValue;
    const cache = this.app.metadataCache.getCache(file.path);

    if (cache?.frontmatter && Object.hasOwn(cache.frontmatter, key)) {
      return cache.frontmatter[key];
    }
    return defaultValue;
  }
}
