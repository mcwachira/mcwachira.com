import { highlightedCodeTree, type HighlightNode } from "./shiki";

function textContent(node: HighlightNode): string {
    if (typeof node.value === "string") return node.value;
    return (node.children ?? []).map(textContent).join("");
}

function languageFrom(code: HighlightNode) {
    const classes = code.properties?.className;
    const classList = typeof classes === "string" ? classes.split(/\s+/) : Array.isArray(classes) ? classes : [];
    const languageClass = classList.find((value): value is string => typeof value === "string" && value.startsWith("language-"));
    return languageClass?.slice("language-".length) || "text";
}

export function rehypeShiki() {
    return (tree: HighlightNode) => {
        const visit = (parent: HighlightNode) => {
            const children = parent.children ?? [];
            for (let index = 0; index < children.length; index += 1) {
                const node = children[index];
                if (node.type === "element" && node.tagName === "pre") {
                    const code = node.children?.find((child) => child.type === "element" && child.tagName === "code");
                    if (code) {
                        const source = textContent(code);
                        const language = languageFrom(code);
                        const highlighted = highlightedCodeTree(source, language);
                        const pre = highlighted?.children?.find((child) => child.type === "element" && child.tagName === "pre");
                        if (pre) {
                            pre.properties = {
                                ...pre.properties,
                                "data-language": language,
                                "data-raw": source,
                            };
                            children[index] = pre;
                            continue;
                        }
                    }
                }
                visit(node);
            }
        };
        visit(tree);
    };
}
