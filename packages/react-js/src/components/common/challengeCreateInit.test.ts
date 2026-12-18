import { challengeCreateInit, type RequestedCredential } from "./ChallengeFlowBase";

const schema = "did:test:schema";
const dmv = "did:test:dmv";

function credentials(requested: RequestedCredential[]): unknown {
  const init = challengeCreateInit(requested);
  if (!init || typeof init.body !== "string") {
    return init;
  }
  return JSON.parse(init.body);
}

describe("challengeCreateInit", () => {
  it("sends attesters as issuers", () => {
    expect(credentials([{ schema, attesters: [dmv] }])).toEqual({
      credentials: [{ schema, issuers: [dmv] }],
    });
  });

  it("treats acceptedAttesters as the same list", () => {
    expect(credentials([{ schema, acceptedAttesters: [dmv] }])).toEqual({
      credentials: [{ schema, issuers: [dmv] }],
    });
  });

  it("keeps a request with no attester list", () => {
    expect(credentials([{ schema }])).toEqual({
      credentials: [{ schema }],
    });
  });

  it("rejects attesters and issuers that name different DIDs", () => {
    expect(
      challengeCreateInit([{ schema, attesters: [dmv], issuers: ["did:test:other"] }])
    ).toBeNull();
  });

  it("rejects a list that is not made of DIDs", () => {
    expect(challengeCreateInit([{ schema, attesters: ["dmv"] }])).toBeNull();
  });
});
