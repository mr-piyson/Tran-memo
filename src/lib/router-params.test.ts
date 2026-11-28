import { describe, expect, it } from "vitest";
import { router } from "@/app/router";

describe("router params", () => {
  it("exposes child params on the root match", async () => {
    await router.navigate({ to: "/settings/$section", params: { section: "general" } });
    const params = router.state.matches.map((match) => match.params);
    expect(params).toContainEqual(expect.objectContaining({ section: "general" }));
    expect(params[0]).toEqual(expect.objectContaining({ section: "general" }));
  });
});
