import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useTranslation } from "react-i18next";
import { redirectToLogin } from "@/lib/auth-utils";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function GuestCheerModal({ open, onOpenChange }: Props) {
  const { t } = useTranslation();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="bg-[#0a0a0a] border-white/10 text-white max-w-sm">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-sm font-display uppercase tracking-[0.2em] text-primary">
            {t("guestGate.title")}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-zinc-300 text-sm normal-case tracking-normal">
            {t("guestGate.body")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="w-full border-white/15 bg-transparent text-zinc-300 hover:bg-white/5 sm:w-auto">
            {t("guestGate.close")}
          </AlertDialogCancel>
          <AlertDialogAction
            className="w-full bg-primary text-black hover:brightness-110 sm:w-auto"
            onClick={() => redirectToLogin()}
          >
            {t("guestGate.login")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
