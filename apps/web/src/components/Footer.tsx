import styles from "./Footer.module.css";

export function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={`container ${styles.inner}`}>
        <div className={styles.brand}>
          <strong>StreamVault</strong>
          <p>Any-file desktop downloads with SaaS licensing. Built to feel light.</p>
        </div>
        <div className={styles.cols}>
          <div>
            <h4>Product</h4>
            <a href="/#product">Features</a>
            <a href="/#download">Download</a>
            <a href="/#pricing">Pricing</a>
            <a href="/unlock-pro">Unlock Pro</a>
          </div>
          <div>
            <h4>Company</h4>
            <a href="/#product">Docs</a>
            <a href="/account">Account</a>
            <a href="/login">Log in</a>
            <a href="/register">Sign up</a>
          </div>
          <div>
            <h4>Dev keys</h4>
            <span>SV-PRO-DEV-0001</span>
            <span>SV-LIFE-DEV-0001</span>
          </div>
        </div>
      </div>
      <div className={styles.bar}>
        <div className="container">
          <span>© {new Date().getFullYear()} StreamVault</span>
          <span>Made with oversized type & soft lavender</span>
        </div>
      </div>
    </footer>
  );
}
