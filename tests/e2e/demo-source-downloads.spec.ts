import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { demoMarkdownSourceRenames } from "@/lib/ux/demo-source-files";

test("English Markdown downloads preserve content and historical links", async ({
  request,
}) => {
  for (const [previous, current] of Object.entries(demoMarkdownSourceRenames)) {
    const legacy = await request.get(`/demo-sources/${previous}`, {
      maxRedirects: 0,
    });
    expect(legacy.status()).toBe(308);
    expect(legacy.headers().location).toBe(`/demo-sources/${current}`);
    const download = await request.get(`/demo-sources/${current}`);
    expect(download.status()).toBe(200);
    expect(await download.body()).toEqual(
      await readFile(`public/demo-sources/${current}`),
    );
  }
});
