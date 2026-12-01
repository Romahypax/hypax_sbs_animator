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
    "revision": "eeb1344b53fb5c678ced62c325a8f6b1"
  }, {
    "url": "pwa-512x512.png",
    "revision": "c6d8218df8d23ef7e6f4bed66fb4ec4a"
  }, {
    "url": "pwa-192x192.png",
    "revision": "d1eedd4b634d817135c1d13363b44a94"
  }, {
    "url": "manifest.webmanifest",
    "revision": "57238c80f96d90ef96e6f91803316bda"
  }, {
    "url": "index.html",
    "revision": "0c4ce01ea7da877e2bb4eeffd0727e8d"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "779df8c0a56003d0cc156cf6a50536cf"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/virtual_pwa-register-CvMYEsCQ.js",
    "revision": null
  }, {
    "url": "assets/sliders-horizontal-ClmZdpdC.js",
    "revision": null
  }, {
    "url": "assets/sequenceExporter-DzAWDR7Z.js",
    "revision": null
  }, {
    "url": "assets/kalam-latin-700-normal-D2H-9ISU-D2H-9ISU.woff2",
    "revision": null
  }, {
    "url": "assets/kalam-latin-700-normal-7TSuSrjP-7TSuSrjP.woff",
    "revision": null
  }, {
    "url": "assets/index-aM8bQ8hN.css",
    "revision": null
  }, {
    "url": "assets/index-DVQLxHcO.js",
    "revision": null
  }, {
    "url": "assets/gifExporter-21cVd169.js",
    "revision": null
  }, {
    "url": "assets/download-OVjEGVk1.js",
    "revision": null
  }, {
    "url": "assets/arrow-left-BMtYcoJy.js",
    "revision": null
  }, {
    "url": "assets/ThemeMenuModal-2f7IzFI-.js",
    "revision": null
  }, {
    "url": "assets/SupportMenuModal-Bhx-7mxZ.js",
    "revision": null
  }, {
    "url": "assets/LogoMenuModal-eFAS8mwj.js",
    "revision": null
  }, {
    "url": "assets/AdvancedSettingsModal-CmQux66S.js",
    "revision": null
  }, {
    "url": "pwa-192x192.png",
    "revision": "d1eedd4b634d817135c1d13363b44a94"
  }, {
    "url": "pwa-512x512.png",
    "revision": "c6d8218df8d23ef7e6f4bed66fb4ec4a"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "eeb1344b53fb5c678ced62c325a8f6b1"
  }, {
    "url": "manifest.webmanifest",
    "revision": "57238c80f96d90ef96e6f91803316bda"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));

}));
