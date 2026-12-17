import { Request } from "express";

export type Role = "pet_owner" | "admin" | "job_seeker" | "ambulance_provider";

export interface TokenPayload {
  _id: string;
  role: Role;
}

export interface AuthRequest extends Request {
  user?: TokenPayload;
}

/** Any stored record: a string id plus free-form fields. */
export interface Doc {
  _id: string;
  createdAt?: string;
  updatedAt?: string;
  [key: string]: any;
}

export interface Store {
  list(collection: string): Promise<Doc[]>;
  get(collection: string, id: string): Promise<Doc | null>;
  findOne(collection: string, predicate: (doc: Doc) => boolean): Promise<Doc | null>;
  create(collection: string, data: Record<string, any>): Promise<Doc>;
  update(collection: string, id: string, patch: Record<string, any>): Promise<Doc | null>;
  remove(collection: string, id: string): Promise<boolean>;
}
