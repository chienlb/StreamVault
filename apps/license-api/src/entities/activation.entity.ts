import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from "typeorm";
import { License } from "./license.entity";

@Entity("activations")
@Unique(["license", "deviceId"])
export class Activation {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @ManyToOne(() => License, (l) => l.activations, { onDelete: "CASCADE" })
  license!: License;

  @Column()
  deviceId!: string;

  @Column({ type: "varchar", length: 255, nullable: true })
  deviceName!: string | null;

  @Column({ type: "varchar", length: 64, nullable: true })
  appVersion!: string | null;

  @Column({ type: "text" })
  tokenId!: string;

  @CreateDateColumn()
  activatedAt!: Date;

  @UpdateDateColumn()
  lastValidatedAt!: Date;
}