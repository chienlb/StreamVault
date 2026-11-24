import Image from "next/image";
import styles from "./BrandLogo.module.css";

type Props = {
  /** Show wordmark next to the mark */
  withWordmark?: boolean;
  className?: string;
  markClassName?: string;
  size?: number;
};

export function BrandLogo({
  withWordmark = true,
  className,
  markClassName,
  size = 34,
}: Props) {
  return (
    <span className={`${styles.brand} ${className ?? ""}`}>
      <Image
        className={`${styles.mark} ${markClassName ?? ""}`}
        src="/brand/logo.png"
        width={size}
        height={size}
        alt=""
        aria-hidden
        priority
      />
      {withWordmark ? (
        <span className={styles.wordmark}>
          Stream<span>Vault</span>
        </span>
      ) : null}
    </span>
  );
}
