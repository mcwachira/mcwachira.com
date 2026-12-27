import { renderProjectImage, projectImageAlt, projectImageSize } from "@/lib/social/project-image";

export const alt = projectImageAlt;
export const size = projectImageSize;
export const contentType = "image/png";

type ImageProps = { params: Promise<{ slug: string }> };
export default async function TwitterImage({ params }: ImageProps) {
    const { slug } = await params;
    return renderProjectImage(slug);
}
