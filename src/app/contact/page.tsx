
import type { Metadata } from "next";

import { Page } from "@/components/page-layout";
import { StructuredData } from "@/components/structured-data";
import { entityGraph, webPageEntity, SITE_ORIGIN } from "@/lib/seo/structured-data";
import ContactForm from "./contact-form";

const title = "Contact";

const description =
    "Contact Charles Wachira about full-stack software development, Zoho CRM architecture, integrations and business automation.";

export const metadata: Metadata = {
    title,
    description,
    alternates: {
        canonical: "https://www.mcwachira.com/contact",
    },
    openGraph: {
        title,
        description,
        type: "website",
        url: "https://www.mcwachira.com/contact",
    },
    twitter: {
        card: "summary_large_image",
        title: "Contact Charles Wachira",
        description,
    },
};

export default function ContactPage() {
    return (
        <Page>
            <StructuredData data={entityGraph(webPageEntity(`${SITE_ORIGIN}/contact`, "Contact Charles Wachira"))} />
            <ContactForm />
        </Page>
    );
}
