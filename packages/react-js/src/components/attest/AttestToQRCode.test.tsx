import React from "react";
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";

import AttestToQRCode from "./AttestToQRCode";
import QRCode from "../signin/QrCode";
import { createAttestToUrl } from "../../utils/attestToUrl";

jest.mock("../signin/QrCode", () => ({
  __esModule: true,
  default: jest.fn(() => <div data-testid="qr-code" />),
}));

const mockQRCode = QRCode as unknown as jest.Mock;

const templateDID = "did:test:template123";
const recipientDID = "did:test:recipient456";

describe("AttestToQRCode", () => {
  beforeEach(() => {
    mockQRCode.mockClear();
  });

  it("encodes the exact /attestTo universal link", () => {
    render(<AttestToQRCode templateDID={templateDID} recipientDID={recipientDID} />);

    expect(screen.getByTestId("qr-code")).toBeInTheDocument();
    expect(mockQRCode.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        value: createAttestToUrl({ templateDID, recipientDID }),
        level: "M",
        size: 212,
      })
    );
  });

  it("forwards size, level, className and baseUrl", () => {
    render(
      <AttestToQRCode
        templateDID={templateDID}
        recipientDID={recipientDID}
        baseUrl="https://dev.selfid.link"
        size={150}
        level="H"
        className="custom-class"
      />
    );

    expect(mockQRCode.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        value: createAttestToUrl({
          templateDID,
          recipientDID,
          baseUrl: "https://dev.selfid.link",
        }),
        size: 150,
        level: "H",
        className: "custom-class",
      })
    );
  });

  it("does not crash and renders no QR when DIDs are invalid", () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

    expect(() =>
      render(<AttestToQRCode templateDID="not-a-did" recipientDID="" />)
    ).not.toThrow();
    expect(screen.queryByTestId("qr-code")).not.toBeInTheDocument();
    expect(warnSpy).toHaveBeenCalledWith(
      "[AttestToQRCode] Not rendering QR code: Both templateDID and recipientDID are required and must start with 'did:'"
    );

    warnSpy.mockRestore();
  });
});
