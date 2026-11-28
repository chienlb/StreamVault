import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { Activation } from "./activation.entity";

export type LicenseTier = "free" | "trial" | "pro" | "lifetime";

@Entity("licenses")
export class License {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ unique: true })
  key!: string;

  @Column({ type: "varchar", length: 32 })
  tier!: LicenseTier;

  @Column({ type: "timestamptz", nullable: true })
  expiresAt!: Date | null;

  @Column({ default: true })
  active!: boolean;

  @Column({ type: "int", default: 1 })
  maxDevices!: number;

  @Column({ type: "uuid", nullable: true })
  accountId!: string | null;

  @Column({ type: "varchar", nullable: true, unique: true })
  checkoutSessionId!: string | null;

  @Column({ type: "varchar", nullable: true, unique: true })
  paymentIntentId!: string | null;

  @OneToMany(() => Activation, (a) => a.license)
  activations!: Activation[];

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}