import "server-only";
import { bundledThemes, createHighlighter, createJavaScriptRegexEngine } from "shiki";

const lightThemeName = "mcwachira-paper";
const darkTheme = {
    name: "mcwachira-navy",
    type: "dark" as const,
    fg: "#EEF3F6",
    bg: "#102532",
    colors: {
        "editor.background": "#102532",
        "editor.foreground": "#EEF3F6",
        "editorLineNumber.foreground": "#9CB0BC",
        "editorLineNumber.activeForeground": "#EEF3F6",
        "editor.selectionBackground": "#365465",
    },
    settings: [
        { scope: ["comment", "punctuation.definition.comment"], settings: { foreground: "#9CB0BC", fontStyle: "italic" } },
        { scope: ["string", "string.quoted", "constant.other.symbol"], settings: { foreground: "#B8D99B" } },
        { scope: ["constant.numeric", "constant.language", "constant.character"], settings: { foreground: "#F2C978" } },
        { scope: ["keyword", "storage", "storage.type", "storage.modifier"], settings: { foreground: "#D2B8FF" } },
        { scope: ["entity.name.function", "support.function", "variable.function"], settings: { foreground: "#7ED7D3" } },
        { scope: ["entity.name.type", "support.type", "entity.name.class"], settings: { foreground: "#8DC8FF" } },
        { scope: ["entity.name.tag", "entity.other.attribute-name"], settings: { foreground: "#FFB4A2" } },
        { scope: ["variable", "variable.other", "variable.parameter", "punctuation", "operator"], settings: { foreground: "#EEF3F6" } },
    ],
};

const languages = ["javascript", "typescript", "jsx", "tsx", "html", "css", "json", "sql", "bash", "python", "php", "go", "yaml", "toml", "xml", "diff"];
const aliases: Record<string, string> = {
    js: "javascript",
    ts: "typescript",
    sh: "bash",
    shell: "bash",
    py: "python",
    yml: "yaml",
    plaintext: "text",
    plain: "text",
    deluge: "text",
};

type Highlighter = Awaited<ReturnType<typeof createHighlighter>>;
let highlighter: Highlighter | null = null;
let highlighterPromise: Promise<Highlighter> | null = null;

export async function prepareArticleHighlighter() {
    if (!highlighterPromise) {
        highlighterPromise = (async () => {
            const githubLight = (await bundledThemes["github-light"]()).default;
            const accessibleLightTokens: Record<string, string> = {
                "#e36209": "#8A3B00",
                "#d73a49": "#A61B1B",
                "#6a737d": "#56616D",
            };
            const tokenColors = githubLight.tokenColors ?? [];
            const accessibleLight = {
                ...githubLight,
                name: lightThemeName,
                tokenColors: tokenColors.map((token) =>
                    accessibleLightTokens[token.settings.foreground?.toLowerCase() ?? ""]
                        ? {
                              ...token,
                              settings: {
                                  ...token.settings,
                                  foreground: accessibleLightTokens[token.settings.foreground?.toLowerCase() ?? ""],
                              },
                          }
                        : token,
                ),
            };
            return createHighlighter({
                langs: languages,
                themes: [accessibleLight, darkTheme],
                // The JS regex engine keeps Shiki tokenization deterministic during static prerender.
                engine: createJavaScriptRegexEngine(),
            });
        })();
    }
    try {
        highlighter = await highlighterPromise;
        return highlighter;
    } catch (error) {
        highlighterPromise = null;
        highlighter = null;
        throw error;
    }
}

export function normalizeCodeLanguage(language?: string) {
    const normalized = language?.trim().toLowerCase() || "text";
    return aliases[normalized] ?? (languages.includes(normalized) ? normalized : "text");
}

function options(language?: string) {
    return {
        lang: normalizeCodeLanguage(language),
        themes: { light: lightThemeName, dark: darkTheme.name },
        defaultColor: false as const,
    };
}

function escapeHtml(value: string) {
    return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}

export function highlightedCodeHtml(source: string, language?: string) {
    if (!highlighter) {
        return `<pre tabindex="0"><code>${escapeHtml(source)}</code></pre>`;
    }
    try {
        return highlighter.codeToHtml(source, options(language));
    } catch {
        return highlighter.codeToHtml(source, options("text"));
    }
}

export interface HighlightNode {
    type: string;
    tagName?: string;
    value?: string;
    properties?: Record<string, unknown>;
    children?: HighlightNode[];
}

export function highlightedCodeTree(source: string, language?: string) {
    if (!highlighter) return null;
    try {
        return highlighter.codeToHast(source, options(language)) as unknown as HighlightNode;
    } catch {
        return highlighter.codeToHast(source, options("text")) as unknown as HighlightNode;
    }
}
