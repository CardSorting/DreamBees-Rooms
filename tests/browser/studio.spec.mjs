import { test, expect } from "@playwright/test";
const room = {
  id: "38000000-0000-4000-8000-000000000003",
  slug: "mainstream",
  title: "Community stream",
  description: "Create with your community.",
  visibility: "public",
  owner_id: null,
  member_count: 0,
  archived: false,
};
async function fixture(page, failed = false) {
  await page.route("**/*", (r) =>
    new URL(r.request().url()).origin === "http://127.0.0.1:3177"
      ? r.continue()
      : r.abort(),
  );
  await page.route("**/api/auth/me", (r) =>
    r.fulfill({ status: 401, json: { user: null } }),
  );
  await page.route("**/api/studio/**", (r) => {
    const resource = new URL(r.request().url()).pathname.split("/").pop();
    return failed
      ? r.fulfill({
          status: 503,
          json: { error: "Studio temporarily unavailable" },
        })
      : r.fulfill({ json: { data: resource === "rooms" ? [room] : [] } });
  });
}
test("studio empty state, auth boundaries and responsive navigation", async ({
  page,
}, info) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await fixture(page);
  await page.goto("/rooms/mainstream");
  await expect(
    page.getByRole("heading", { name: "Community stream" }),
  ).toBeVisible();
  await expect(
    page.getByText("No artwork here yet.", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Generate image" }),
  ).toBeDisabled();
  await page.getByRole("link", { name: "Conversation", exact: true }).click();
  await expect(page.getByRole("button", { name: "Join audio" })).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Generate image" }),
  ).toBeHidden();
  await page.getByRole("link", { name: "Gallery", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Generate image" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Battle royale", exact: true }),
  ).toHaveAttribute("href", "/tournament");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: info.outputPath("studio-empty.png"),
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
test("load failure is visible and refresh recovers without fake artwork", async ({
  page,
}) => {
  await fixture(page, true);
  await page.goto("/rooms/mainstream");
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "Studio temporarily unavailable",
  );
  await fixture(page);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(
    page.getByRole("heading", { name: "Community stream" }),
  ).toBeVisible();
  await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
});
test("saved and creator routes do not render demo identities", async ({
  page,
}) => {
  await fixture(page);
  await page.goto("/watchlist");
  await expect(
    page.getByRole("heading", { name: "Saved artwork and rooms" }),
  ).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Biomorphic Orchid");
  await page.goto("/u/unknown");
  await expect(page.getByText("Creator not found.")).toBeVisible();
});
test("authenticated generation and bookmark actions use durable API records", async ({
  page,
}) => {
  const uid = "38000000-0000-4000-8000-000000000001";
  const creator = {
    id: uid,
    handle: "real_creator",
    display_name: "Real Creator",
    followers: 0,
    following: 0,
  };
  await fixture(page);
  await page.route("**/api/auth/me", (r) =>
    r.fulfill({ json: { user: { id: uid } } }),
  );
  let artworks = [],
    generation,
    bookmarked = false;
  await page.route("**/api/studio/**", (r) => {
    const resource = new URL(r.request().url()).pathname.split("/").pop();
    if (resource === "generate") {
      generation = r.request().postDataJSON();
      artworks = [
        {
          id: "38000000-0000-4000-8000-000000000004",
          room_id: room.id,
          user_id: uid,
          creator,
          prompt: generation.prompt,
          created_at: new Date().toISOString(),
          image_url:
            "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==",
          like_count: 0,
          bookmarked,
        },
      ];
      return r.fulfill({ json: { data: { status: "succeeded" } } });
    }
    if (resource === "artwork_bookmarks" && r.request().method() === "POST") {
      bookmarked = true;
      artworks[0].bookmarked = true;
      return r.fulfill({ json: { data: true } });
    }
    const data =
      resource === "rooms"
        ? [{ ...room, owner_id: uid }]
        : resource === "profiles"
          ? [creator]
          : resource === "artworks"
            ? artworks
            : resource === "members"
              ? [{ room_id: room.id, user_id: uid }]
              : [];
    return r.fulfill({ json: { data } });
  });
  await page.goto("/rooms/mainstream");
  await expect(
    page.getByRole("button", { name: "Generate image" }),
  ).toBeEnabled();
  await page
    .getByLabel("Describe your image")
    .fill("A real garden, not a simulated canvas");
  await page.getByRole("button", { name: "Generate image" }).click();
  await expect(page.locator(".studio-gallery")).toContainText(
    "A real garden, not a simulated canvas",
  );
  expect(generation.room_id).toBe(room.id);
  expect(generation.id).toMatch(/^[0-9a-f-]{36}$/);
  await page
    .locator(".studio-gallery")
    .getByRole("button", { name: "Save", exact: true })
    .click();
  await expect(
    page
      .locator(".studio-gallery")
      .getByRole("button", { name: "Unsave", exact: true }),
  ).toBeVisible();
  expect(bookmarked).toBe(true);
});

test("retired prototype URLs resolve to the real empty battle catalog", async ({
  page,
}) => {
  await fixture(page);
  await page.route("**/api/battles", (r) =>
    r.fulfill({ json: { battles: [] } }),
  );
  await page.goto("/tournament/ranked/leaderboard");
  await expect(page).toHaveURL(/\/tournament$/);
  await expect(
    page.getByRole("heading", { name: "Battle royale", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("No battles are available yet.", { exact: false }),
  ).toBeVisible();
  await expect(page.locator("main")).not.toContainText(
    /LeadDesigner|Gold Visualist|practice simulation|1,500 REP/,
  );
});
