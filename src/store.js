export class Repository {
  constructor(db, owner) {
    this.db = db;
    this.owner = owner;
  }
  async list(kind) {
    const out = await this.db
      .prepare(
        "SELECT payload,revision FROM records WHERE owner=? AND kind=? ORDER BY id DESC",
      )
      .bind(this.owner, kind)
      .all();
    return out.results.map((r) => ({
      ...JSON.parse(r.payload),
      revision: r.revision,
    }));
  }
  async get(kind, id) {
    const r = await this.db
      .prepare(
        "SELECT payload,revision FROM records WHERE owner=? AND kind=? AND id=?",
      )
      .bind(this.owner, kind, id)
      .first();
    return r ? { ...JSON.parse(r.payload), revision: r.revision } : null;
  }
  async insert(kind, row) {
    await this.db
      .prepare("INSERT INTO records(owner,kind,id,payload) VALUES(?,?,?,?)")
      .bind(this.owner, kind, row.id, JSON.stringify(row))
      .run();
    return { ...row, revision: 1 };
  }
  async replace(kind, row, revision) {
    const res = await this.db
      .prepare(
        "UPDATE records SET payload=?,revision=revision+1 WHERE owner=? AND kind=? AND id=? AND revision=?",
      )
      .bind(JSON.stringify(row), this.owner, kind, row.id, revision)
      .run();
    return res.meta.changes === 1;
  }
}
