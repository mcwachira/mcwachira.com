// Reject executable MDX and allow only static, known markup and local components.
const attributes = new Set(["href", "src", "alt", "title", "width", "height", "type", "language", "filename", "caption", "videoId", "open"]);
const elements = new Set(["Callout", "CodeExample", "ImageWithCaption", "YouTubeEmbed", "ComparisonTable", "ExternalLink", "h1", "h2", "h3", "h4", "h5", "h6", "p", "a", "img", "strong", "em", "b", "i", "u", "s", "del", "code", "pre", "blockquote", "ul", "ol", "li", "hr", "br", "table", "thead", "tbody", "tr", "th", "td", "caption", "div", "span", "details", "summary"]);

type Node = { type: string; name?: string | null; url?: string; attributes?: { type: string; name?: string; value?: unknown }[]; children?: Node[] };

function safeUrl(url: string) {
    return !/[\u0000-\u0020\\]/.test(url) && !url.startsWith("//")
        && (!/^[\w+.-]+:/.test(url) || /^(https?:\/\/|mailto:)/i.test(url));
}

const optionalText = (value: unknown) => value === undefined || typeof value === "string";
const requiredUrl = (value: unknown) => typeof value === "string" && value.length > 0 && safeUrl(value);
const optionalDimension = (value: unknown) => value === undefined
    || ((typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value)))
        && Number.isSafeInteger(Number(value)) && Number(value) > 0);

// Validate at compilation and at component entry: compiled React elements render
// after ArticleRenderer's compilation catch has finished.
export function hasValidMdxComponentProps(name: string, props: Record<string, unknown>) {
    switch (name) {
        case "ExternalLink":
            return requiredUrl(props.href);
        case "Callout":
            return optionalText(props.title) && (props.type === undefined
                || (typeof props.type === "string" && ["note", "warning", "tip", "danger"].includes(props.type)));
        case "CodeExample":
            return [props.language, props.title, props.filename].every(optionalText);
        case "ImageWithCaption":
            return requiredUrl(props.src) && [props.alt, props.caption].every(optionalText)
                && [props.width, props.height].every(optionalDimension);
        case "YouTubeEmbed":
            return typeof props.videoId === "string" && /^[\w-]+$/.test(props.videoId) && optionalText(props.title);
        case "ComparisonTable":
            return optionalText(props.caption)
                && (props.headers === undefined || (Array.isArray(props.headers) && props.headers.every(value => typeof value === "string")))
                && (props.rows === undefined || (Array.isArray(props.rows) && props.rows.every(row => Array.isArray(row)
                    && row.every(value => typeof value === "string" || (typeof value === "number" && Number.isFinite(value))))));
        default:
            return true;
    }
}

export function restrictMdx() {
    return function visit(node: Node) {
        if (node.url && !safeUrl(node.url)) throw new Error("Unsafe content URL.");
        if (["mdxjsEsm", "mdxFlowExpression", "mdxTextExpression"].includes(node.type)) {
            throw new Error("JavaScript is not permitted in external articles.");
        }
        if (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") {
            if (node.name && !elements.has(node.name)) throw new Error("Unsupported MDX element.");
            const props: Record<string, unknown> = {};
            for (const attribute of node.attributes ?? []) {
                if (attribute.type !== "mdxJsxAttribute" || !attribute.name || !attributes.has(attribute.name)
                    || (attribute.value !== null && typeof attribute.value !== "string")) {
                    throw new Error("Only static MDX attributes are permitted.");
                }
                if (attribute.value === null && !(node.name === "details" && attribute.name === "open")) {
                    throw new Error("Only the details open attribute may be a static boolean.");
                }
                if (["href", "src"].includes(attribute.name) && typeof attribute.value === "string") {
                    if (!safeUrl(attribute.value)) throw new Error("Unsafe content URL.");
                }
                props[attribute.name] = attribute.value === null ? true : attribute.value;
            }
            if (node.name && !hasValidMdxComponentProps(node.name, props)) throw new Error("Invalid MDX component properties.");
        }
        node.children?.forEach(visit);
    };
}
