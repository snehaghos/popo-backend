import mongoose, { Model } from "mongoose";
import type { Doc, Store } from "../types";

/** MongoDB-backed store using one schema-free collection per name. */
export class MongoStore implements Store {
  private models = new Map<string, Model<any>>();

  private model(collection: string): Model<any> {
    let model = this.models.get(collection);
    if (!model) {
      const schema = new mongoose.Schema({}, { strict: false, id: false, collection, timestamps: true, versionKey: false });
      model = mongoose.models[collection] ?? mongoose.model(collection, schema);
      this.models.set(collection, model);
    }
    return model;
  }

  private toDoc(raw: any): Doc {
    const obj = typeof raw?.toObject === "function" ? raw.toObject() : raw;
    return { ...obj, _id: String(obj._id) };
  }

  async list(collection: string): Promise<Doc[]> {
    const docs = await this.model(collection).find({}).lean();
    return docs.map((doc: any) => this.toDoc(doc));
  }

  async get(collection: string, id: string): Promise<Doc | null> {
    if (!mongoose.isValidObjectId(id)) return null;
    const doc = await this.model(collection).findById(id).lean();
    return doc ? this.toDoc(doc) : null;
  }

  async findOne(collection: string, predicate: (doc: Doc) => boolean): Promise<Doc | null> {
    const docs = await this.list(collection);
    return docs.find(predicate) ?? null;
  }

  async create(collection: string, data: Record<string, any>): Promise<Doc> {
    const doc = await this.model(collection).create(data);
    return this.toDoc(doc);
  }

  async update(collection: string, id: string, patch: Record<string, any>): Promise<Doc | null> {
    if (!mongoose.isValidObjectId(id)) return null;
    const doc = await this.model(collection).findByIdAndUpdate(id, { $set: patch }, { new: true }).lean();
    return doc ? this.toDoc(doc) : null;
  }

  async remove(collection: string, id: string): Promise<boolean> {
    if (!mongoose.isValidObjectId(id)) return false;
    const res = await this.model(collection).findByIdAndDelete(id);
    return Boolean(res);
  }
}
