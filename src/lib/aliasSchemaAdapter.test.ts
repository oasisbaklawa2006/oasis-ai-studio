import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "@/integrations/supabase/types";
import {
  insertProductAlias,
  isAliasSchemaMismatchError,
  queryAliasesByPattern,
  queryProductAliasesForProductsResult,
} from "./aliasSchemaAdapter";

function fixture(error: { message: string } | null = null) {
  const result = { data: error ? null : { id: "alias-id" }, error };
  const rpc = vi.fn(async () => result);
  const order = vi.fn(async () => ({ data: [], error }));
  const ids = vi.fn(() => ({ order }));
  const ilike = vi.fn(async () => ({ data: [], error }));
  const select = vi.fn(() => ({ in: ids, ilike }));
  const from = vi.fn(() => ({ select }));
  return {
    client: { from, rpc } as unknown as SupabaseClient<Database>,
    from,
    rpc,
    select,
    ids,
    ilike,
  };
}
const valid = {
  product_id: " core-id ",
  alias: " Baklava ",
  canonical_name: " Canonical name ",
  language: "ar",
  is_active: true,
};

describe("canonical Core aliases", () => {
  it("identifies historical schema errors without retrying another authority", () => {
    expect(isAliasSchemaMismatchError("column product_aliases.alias does not exist")).toBe(true);
    expect(isAliasSchemaMismatchError("duplicate key value violates unique constraint")).toBe(
      false,
    );
  });
  it("adds an alias through Core's governed writer, never the table", async () => {
    const f = fixture();
    expect(await insertProductAlias(f.client, valid)).toEqual({
      data: { id: "alias-id" },
      error: null,
    });
    expect(f.rpc).toHaveBeenCalledExactlyOnceWith("upsert_product_alias_governed", {
      p_product_id: "core-id",
      p_alias: "Baklava",
    });
    expect(f.from).not.toHaveBeenCalled();
  });
  it.each(["product_id", "alias"] as const)(
    "rejects missing %s before a network write",
    async (key) => {
      const f = fixture();
      expect((await insertProductAlias(f.client, { ...valid, [key]: " " })).error).not.toBeNull();
      expect(f.rpc).not.toHaveBeenCalled();
    },
  );
  it.each([
    ["ALIAS_WRITE_FORBIDDEN", /only admins/],
    ["PRODUCT_ALIAS_COLLISION", /another product/],
    ["some other failure", /^some other failure$/],
  ])("explains Core's %s refusal without retrying", async (message, expected) => {
    const f = fixture({ message });
    const { data, error } = await insertProductAlias(f.client, valid);
    expect(data).toBeNull();
    expect(error?.message).toMatch(expected);
    expect(f.rpc).toHaveBeenCalledTimes(1);
  });
  it("returns uncertain network failures without retrying the mutation", async () => {
    const f = fixture();
    f.rpc.mockRejectedValueOnce(new Error("connection interrupted"));
    expect((await insertProductAlias(f.client, valid)).error?.message).toBe(
      "connection interrupted",
    );
    expect(f.rpc).toHaveBeenCalledTimes(1);
  });
  it("deduplicates product IDs and queries no absent metadata columns", async () => {
    const f = fixture();
    await queryProductAliasesForProductsResult(f.client, [" core-id ", "core-id", ""]);
    expect(f.ids).toHaveBeenCalledWith("product_id", ["core-id"]);
    expect(f.select).toHaveBeenCalledWith("id, alias_text, canonical_name, product_id");
  });
  it("keeps alias patterns out of PostgREST logical filter grammar", async () => {
    const f = fixture();
    const pattern = "%,product_id.eq.other)%";
    await queryAliasesByPattern(f.client, pattern);
    expect(f.ilike).toHaveBeenCalledWith("alias_text", pattern);
  });
});
