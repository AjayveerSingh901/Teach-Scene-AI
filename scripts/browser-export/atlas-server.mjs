// Only this test process loads the Studio with prefixed MongoDB collections.
import assert from 'node:assert/strict';
import { Db } from 'mongodb';

const {QA_PREFIX: prefix, MONGODB_DATABASE: database} = process.env;
assert.match(prefix, /^qa_[a-f0-9]{16}_$/);
assert.ok(database && !process.env.TEACHSCENE_PUBLIC_ORIGIN && !process.env.TEACHSCENE_S3_BUCKET);
const collection = Db.prototype.collection;
Db.prototype.collection = function (name, options) {
  assert.equal(this.databaseName, database);
  return collection.call(this, prefix + name, options);
};
await import('../../dist/server.mjs');
