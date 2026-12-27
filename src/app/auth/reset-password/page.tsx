import type { Metadata } from "next";
import ResetPasswordForm from "./reset-password-form";

export const metadata: Metadata = {
    title: "Set a new password",
    robots: { index: false, follow: false },
    alternates: { canonical: null },
};

export default function ResetPasswordPage() {
    return <ResetPasswordForm />;
}
