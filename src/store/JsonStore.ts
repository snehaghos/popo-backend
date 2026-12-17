import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { Doc, Store } from "../types";

type DbFile = Record<string, Doc[]>;

/** File-backed store used when MongoDB is not reachable. Data lives in data/db.json. */
export class JsonStore implements Store {
  private file: string;
  private data: DbFile | null = null;

  constructor(file = path.join(process.cwd(), "data", "db.json")) {
    this.file = file;
  }

  private load(): DbFile {
    if (this.data) return this.data;
    try {
      if (fs.existsSync(this.file)) {
        this.data = JSON.parse(fs.readFileSync(this.file, "utf8")) as DbFile;
      } else {
        this.data = {};
      }
    } catch {
      this.data = {};
    }
    return this.data;
  }

  private save() {
    const dir = path.dirname(this.file);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.data ?? {}, null, 2), "utf8");
  }

  private collection(name: string): Doc[] {
    const db = this.load();
    if (!db[name]) db[name] = [];
    return db[name];
  }

  async list(collection: string): Promise<Doc[]> {
    return [...this.collection(collection)];
  }

  async get(collection: string, id: string): Promise<Doc | null> {
    return this.collection(collection).find((doc) => doc._id === id) ?? null;
  }

  async findOne(collection: string, predicate: (doc: Doc) => boolean): Promise<Doc | null> {
    return this.collection(collection).find(predicate) ?? null;
  }

  async create(collection: string, data: Record<string, any>): Promise<Doc> {
    const now = new Date().toISOString();
    const doc: Doc = { ...data, _id: crypto.randomUUID(), createdAt: now, updatedAt: now };
    this.collection(collection).push(doc);
    this.save();
    return doc;
  }

  async update(collection: string, id: string, patch: Record<string, any>): Promise<Doc | null> {
    const doc = this.collection(collection).find((entry) => entry._id === id);
    if (!doc) return null;
    Object.assign(doc, patch, { updatedAt: new Date().toISOString() });
    this.save();
    return doc;
  }

  async remove(collection: string, id: string): Promise<boolean> {
    const items = this.collection(collection);
    const index = items.findIndex((doc) => doc._id === id);
    if (index === -1) return false;
    items.splice(index, 1);
    this.save();
    return true;
  }
}
