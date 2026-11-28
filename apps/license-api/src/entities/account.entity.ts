import { Column, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity("accounts")
export class Account {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ unique: true, length: 254 })
  email!: string;

  @Column({ length: 100 })
  name!: string;

  @Column()
  passwordHash!: string;

  @Column({ type: "timestamptz", nullable: true })
  trialStartedAt!: Date | null;

  @Column({ type: "varchar", length: 64, nullable: true, unique: true })
  resetTokenHash!: string | null;

  @Column({ type: "timestamptz", nullable: true })
  resetExpiresAt!: Date | null;
}

@Entity("account_sessions")
export class AccountSession {
  @Column({ primary: true, length: 64 })
  tokenHash!: string;

  @Column({ type: "uuid" })
  accountId!: string;

  @Column({ type: "timestamptz" })
  expiresAt!: Date;
}
