export interface ArticleHeading {
    id: string;
    level: 2 | 3 | 4;
    title: string;
}

export function headingId(title: string, seen: Map<string, number>) {
    const base = title
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
        .replace(/^-+|-+$/g, "") || "section";
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}-${count + 1}`;
}

function headingText(source: string) {
    const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
    return source
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1")
        .replace(/`+([^`]*?)`+/g, "$1")
        .replace(/<[^>]*>/g, "")
        .replace(/\\([\\`*_{}\[\]()#+\-.!|>])/g, "$1")
        .replace(/&#(\d+);/g, (entity, codePoint: string) => {
            const number = Number(codePoint);
            return Number.isInteger(number) && number >= 0 && number <= 0x10ffff ? String.fromCodePoint(number) : entity;
        })
        .replace(/&#x([\da-f]+);/gi, (entity, codePoint: string) => {
            const number = Number.parseInt(codePoint, 16);
            return Number.isInteger(number) && number >= 0 && number <= 0x10ffff ? String.fromCodePoint(number) : entity;
        })
        .replace(/&(amp|lt|gt|quot|apos|nbsp);/gi, (entity, name: string) => entities[name.toLowerCase()] ?? entity)
        .replace(/[*_~]/g, "")
        .replace(/\s+/g, " ")
        .trim();
}

export function extractArticleHeadings(source: string): ArticleHeading[] {
    const lines = source.replace(/\r\n?/g, "\n").split("\n");
    const headings: ArticleHeading[] = [];
    const seen = new Map<string, number>();
    let fence: { marker: string; length: number } | null = null;

    for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index];
        const fenceMatch = line.match(/^ {0,3}(`{3,}|~{3,})/);
        if (fenceMatch) {
            const marker = fenceMatch[1][0];
            if (!fence) {
                fence = { marker, length: fenceMatch[1].length };
            } else if (fence.marker === marker && fenceMatch[1].length >= fence.length) {
                fence = null;
            }
            continue;
        }
        if (fence) continue;

        const quote = line.match(/^ {0,3}>[ \t]?(.*)$/);
        const headingLine = quote?.[1] ?? line;
        const atx = headingLine.match(/^ {0,3}(#{1,6})(?:[ \t]+|$)(.*?)[ \t]*#*[ \t]*$/);
        let level: number | null = atx ? atx[1].length : null;
        let rawTitle = atx?.[2] ?? "";

        if (!atx && index + 1 < lines.length && /^ {0,3}(?:=+|-+)[ \t]*$/.test(lines[index + 1])) {
            level = lines[index + 1].trimStart()[0] === "=" ? 1 : 2;
            rawTitle = headingLine.trim();
            index += 1;
        }

        if (level === null || level > 4) continue;
        const title = headingText(rawTitle);
        if (!title) continue;
        const renderedLevel = Math.max(2, level) as ArticleHeading["level"];
        headings.push({ id: headingId(title, seen), level: renderedLevel, title });
    }

    return headings;
}
