import { createAttestToUrl, DEFAULT_ATTEST_TO_BASE_URL } from "./attestToUrl";

const templateDID = "did:test:template123";
const recipientDID = "did:test:recipient456";

describe("createAttestToUrl", () => {
  it("builds the default selfid.link universal link", () => {
    expect(createAttestToUrl({ templateDID, recipientDID })).toBe(
      `${DEFAULT_ATTEST_TO_BASE_URL}/attestTo?template=${encodeURIComponent(
        templateDID
      )}&to=${encodeURIComponent(recipientDID)}`
    );
  });

  it("URL-encodes both DIDs", () => {
    const url = createAttestToUrl({
      templateDID: "did:test:a&b=c",
      recipientDID: "did:test:x y",
    });
    const parsed = new URL(url);
    expect(parsed.searchParams.get("template")).toBe("did:test:a&b=c");
    expect(parsed.searchParams.get("to")).toBe("did:test:x y");
  });

  it("respects a custom baseUrl", () => {
    const url = createAttestToUrl({
      templateDID,
      recipientDID,
      baseUrl: "https://dev.selfid.link",
    });
    expect(url.startsWith("https://dev.selfid.link/attestTo?template=")).toBe(true);
  });

  it("strips trailing slashes from baseUrl", () => {
    const url = createAttestToUrl({
      templateDID,
      recipientDID,
      baseUrl: "https://dev.selfid.link/",
    });
    expect(url.startsWith("https://dev.selfid.link/attestTo?")).toBe(true);
  });

  it.each([
    ["empty templateDID", { templateDID: "", recipientDID }],
    ["empty recipientDID", { templateDID, recipientDID: "" }],
    ["non-did templateDID", { templateDID: "template123", recipientDID }],
    ["non-did recipientDID", { templateDID, recipientDID: "user@example.com" }],
    [
      "missing DIDs",
      { templateDID: undefined, recipientDID: undefined } as unknown as {
        templateDID: string;
        recipientDID: string;
      },
    ],
  ])("throws on %s", (_label, options) => {
    expect(() => createAttestToUrl(options)).toThrow(
      "Both templateDID and recipientDID are required and must start with 'did:'"
    );
  });
});
