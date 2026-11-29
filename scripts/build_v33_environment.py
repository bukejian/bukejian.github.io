"""Prefilter the original corridor HDR with the same r128 PMREM used by the site."""
import base64
import gzip
import struct

import qa_v30_full as runtime
from qa_v33_full import ROOT, serve

CAPTURE = """(async () => {
  async function script(url) {
    await new Promise((resolve, reject) => {
      const tag = document.createElement('script');
      tag.src = url;
      tag.onload = resolve;
      tag.onerror = reject;
      document.head.append(tag);
    });
  }
  await script('/vendor/three-r128.min.js');
  await script('/vendor/RGBELoader-r128.js');
  const T = window.THREE;
  const renderer = new T.WebGLRenderer({ powerPreference: 'high-performance' });
  const source = await new T.RGBELoader().setDataType(T.HalfFloatType)
    .loadAsync('/assets/materials-v32/courtyard/courtyard_1k.hdr');
  const pmrem = new T.PMREMGenerator(renderer);
  const target = pmrem.fromEquirectangular(source);
  const { width, height, texture } = target;
  if (texture.type !== T.UnsignedByteType || texture.format !== T.RGBAFormat
      || texture.encoding !== T.RGBEEncoding || texture.mapping !== T.CubeUVReflectionMapping) {
    throw new Error('Unexpected r128 PMREM texture format');
  }
  const pixels = new Uint8Array(width * height * 4);
  renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
  if (renderer.getContext().getError() || !pixels.some(pixel => pixel > 0)) {
    throw new Error('Unable to read r128 PMREM pixels');
  }
  const chunks = [];
  for (let index = 0; index < pixels.length; index += 32768) {
    chunks.push(String.fromCharCode(...pixels.subarray(index, index + 32768)));
  }
  target.dispose();
  pmrem.dispose();
  source.dispose();
  renderer.dispose();
  return { width, height, pixels: btoa(chunks.join('')) };
})()"""


def main():
    with serve():
        browser = runtime.Browser(640, 480, runtime.CHROME)
        try:
            browser.call("Page.navigate", {"url": runtime.URL + "vendor/"})
            browser.wait_js("document.readyState === 'complete'")
            result = browser.ev(CAPTURE)
        finally:
            browser.close()
    destination = ROOT / "assets/overview-v33/architectural-pmrem-v33.bin"
    raw = struct.pack("<HH", result["width"], result["height"]) + base64.b64decode(result["pixels"], validate=True)
    destination.write_bytes(gzip.compress(raw, compresslevel=9, mtime=0))
    print(f"{destination.name}: {result['width']} × {result['height']}, {destination.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
