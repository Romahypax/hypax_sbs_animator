/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-7e5eb42b'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "6009569fb9cfee4f6aa20192e6e084dc"
  }, {
    "url": "pwa-512x512.png",
    "revision": "a0ce9301d4a2d8b9eac9fc8e5f78087d"
  }, {
    "url": "pwa-192x192.png",
    "revision": "16d6427092ecfbe86a3d9c34c67fbfca"
  }, {
    "url": "manifest.webmanifest",
    "revision": "57238c80f96d90ef96e6f91803316bda"
  }, {
    "url": "logo.svg",
    "revision": "175a7a889c7995d67abae22973631ff2"
  }, {
    "url": "index.html",
    "revision": "b14fe1eaf17962cbfcb5c2c496b6f74e"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "0bd96d0d3c14c21550ce24ab4aeb0cd5"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/virtual_pwa-register-BsFKX3OY.js",
    "revision": null
  }, {
    "url": "assets/sequenceExporter-CUNc4GRK.js",
    "revision": null
  }, {
    "url": "assets/kalam-latin-700-normal-D2H-9ISU-D2H-9ISU.woff2",
    "revision": null
  }, {
    "url": "assets/kalam-latin-700-normal-7TSuSrjP-7TSuSrjP.woff",
    "revision": null
  }, {
    "url": "assets/index-GOZ_v7uv.js",
    "revision": null
  }, {
    "url": "assets/index-DmsEZmRl.css",
    "revision": null
  }, {
    "url": "assets/gifExporter-YfvaK91V.js",
    "revision": null
  }, {
    "url": "assets/download-OVjEGVk1.js",
    "revision": null
  }, {
    "url": "assets/LogoMenuModal-DPrfwuMP.js",
    "revision": null
  }, {
    "url": "pwa-192x192.png",
    "revision": "16d6427092ecfbe86a3d9c34c67fbfca"
  }, {
    "url": "pwa-512x512.png",
    "revision": "a0ce9301d4a2d8b9eac9fc8e5f78087d"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "6009569fb9cfee4f6aa20192e6e084dc"
  }, {
    "url": "manifest.webmanifest",
    "revision": "57238c80f96d90ef96e6f91803316bda"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));

}));
