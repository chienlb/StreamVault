import type { Metadata } from "next";
import { PasswordRecovery } from "@/components/PasswordRecovery";
import { SiteHeader } from "@/components/SiteHeader";
import styles from "../login/login.module.css";

export const metadata: Metadata = {
  title: "Reset password — StreamVault",
  referrer: "no-referrer",
  robots: {index: false, follow: false},
};

export default function ResetPasswordPage() {
  return (
    <>
      <SiteHeader solid />
      <main className="section">
        <div className="container">
          <div className={styles.formShell}><PasswordRecovery /></div>
        </div>
      </main>
    </>
  );
}
