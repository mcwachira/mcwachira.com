import { toast } from "@/components/ui/toast";

export type AdminFeedbackType = "success" | "error" | "warning" | "info" | "loading";

export type AdminFeedback = {
    id: string;
    title: string;
    description?: string;
    type: AdminFeedbackType;
    timeout?: number;
};

function timeoutFor(type: AdminFeedbackType) {
    if (type === "loading" || type === "error" || type === "warning") return 0;
    return 6000;
}

export function notifyAdminAction(feedback: AdminFeedback) {
    return toast.add({
        id: `admin:${feedback.id}`,
        title: feedback.title,
        description: feedback.description,
        type: feedback.type,
        timeout: feedback.timeout ?? timeoutFor(feedback.type),
        priority: feedback.type === "error" || feedback.type === "warning" ? "high" : "low",
    });
}

export function startAdminAction(id: string, title: string, description: string) {
    return notifyAdminAction({ id, title, description, type: "loading" });
}

export function finishAdminAction(id: string, feedback: Omit<AdminFeedback, "id">) {
    toast.update(`admin:${id}`, {
        title: feedback.title,
        description: feedback.description,
        type: feedback.type,
        timeout: feedback.timeout ?? timeoutFor(feedback.type),
        priority: feedback.type === "error" || feedback.type === "warning" ? "high" : "low",
    });
}
