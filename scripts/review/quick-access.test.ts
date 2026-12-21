import { test } from "node:test";
import assert from "node:assert/strict";
import { shortcutIds, quickAccessLinks, resourceChoices } from "../../src/lib/quick-access.ts";
const categories = [{ id: "one", name: "Resources", links: ["a", "b", "c", "d"].map(id => ({ id, title: id, url: id + ".invalid" })) }] as any;
const ids = (company?: unknown, personal?: unknown, resources = categories) => quickAccessLinks(resources, company, personal).map(link => link.id);
test("unconfigured and reset choices use company then existing resource order", () => {
 assert.deepEqual(ids(), ["a", "b", "c"]);
 assert.deepEqual(ids(["d", "a"], null), ["d", "a"]);
 assert.deepEqual(ids(null, null), ["a", "b", "c"]);
});
test("explicit empty personal or company selections hide shortcuts without fallback", () => {
 assert.deepEqual(ids(["a"], []), []);
 assert.deepEqual(ids([], null), []);
});
test("personal order wins; current permission filtering never adds or backfills restricted resources", () => {
 assert.deepEqual(ids(["a", "b"], ["d", "restricted", "b"]), ["d", "b"]);
 assert.deepEqual(ids(["restricted"], null), []);
 assert.deepEqual(ids(["a", "b"], ["a", "b"], [{ ...categories[0], links: [categories[0].links[1]] }]), ["b"]);
});
test("malformed saved data safely inherits; configuration is bounded and duplicates collapse", () => {
 for (const invalid of [{}, true, 7, ["a", "b", "c", "d"], [null], [""], "bad-json"]) assert.equal(shortcutIds(invalid), undefined);
 assert.deepEqual(shortcutIds('["d","a"]'), ["d", "a"]);
 assert.deepEqual(ids(["c"], [1]), ["c"]);
 assert.deepEqual(shortcutIds(["a", "a", "b"]), ["a", "b"]);
});
test("resource identity and link handling metadata are reused without mutating data", () => {
 const input = [...categories, { id: "two", name: "Other", links: [categories[0].links[0]] }];
 assert.equal(resourceChoices(input).length, 4);
 assert.equal(quickAccessLinks(categories, ["d"], undefined)[0].url, "d.invalid");
 assert.equal(quickAccessLinks(categories, ["d"], undefined)[0].categoryName, "Resources");
 assert.deepEqual(categories[0].links.map(link => link.id), ["a", "b", "c", "d"]);
});
