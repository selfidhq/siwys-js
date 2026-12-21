# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# [0.41.0](https://github.com/selfidhq/siwys-js/compare/@selfidhq/siwys-api-js@0.0.4...@selfidhq/siwys-api-js@0.41.0) (2026-12-21)


### Bug Fixes

* align default gatekeeper port to 4224 ([#99](https://github.com/selfidhq/siwys-js/issues/99)) ([b2fefbb](https://github.com/selfidhq/siwys-js/commit/b2fefbb2454190e3e13ae2b6b52be93442d5fe56))
* **keymaster:** update config and call provided loadWallet() on startup ([#17](https://github.com/selfidhq/siwys-js/issues/17)) ([b3cf5d1](https://github.com/selfidhq/siwys-js/commit/b3cf5d16d510358bb0a05b267605460f5bacc5a1))
* **wallet:** remove nested challenge ([#25](https://github.com/selfidhq/siwys-js/issues/25)) ([804a195](https://github.com/selfidhq/siwys-js/commit/804a1959f2b03a668211cfbf52ca93d465e68f47))


### Features

* account for encrypted wallet ([#71](https://github.com/selfidhq/siwys-js/issues/71)) ([5a930f6](https://github.com/selfidhq/siwys-js/commit/5a930f6c58723ee1296ff99dd1325e7a956e12fc))
* add unpublishCredential to keymaster SDK packages ([#95](https://github.com/selfidhq/siwys-js/issues/95)) ([9bff448](https://github.com/selfidhq/siwys-js/commit/9bff4480c69f1c29166dd20813bf6d3527b8f0cb))
* added optional wallet parameter to backup wallet method ([#77](https://github.com/selfidhq/siwys-js/issues/77)) ([60faff6](https://github.com/selfidhq/siwys-js/commit/60faff61883ea7c366b00fbe5dcf7d93798f6433))
* added private gatekepeer instance to siwys-js api ([#58](https://github.com/selfidhq/siwys-js/issues/58)) ([73b0475](https://github.com/selfidhq/siwys-js/commit/73b047506d39b7b5ce97f0af818006c440c96337))
* adding gatekepeer client for js sdk ([#46](https://github.com/selfidhq/siwys-js/issues/46)) ([0ad432a](https://github.com/selfidhq/siwys-js/commit/0ad432a702dc19991675351fed891cb90c48d697))
* **api-js,react-native:** support accepted attesters in createChallenge ([#107](https://github.com/selfidhq/siwys-js/issues/107)) ([faa6557](https://github.com/selfidhq/siwys-js/commit/faa65574a44b4fe1a29d4a2d4cc2a37f547a0a4d))
* **sapp-1241:** update Keymaster 2.2.0 ([#94](https://github.com/selfidhq/siwys-js/issues/94)) ([bbd7686](https://github.com/selfidhq/siwys-js/commit/bbd76868b356c3d3fcd72331bcf35c091e8e4114))
* **sapp-127:** added vp credential as verify response dto ([#32](https://github.com/selfidhq/siwys-js/issues/32)) ([6f91121](https://github.com/selfidhq/siwys-js/commit/6f91121ec864f1ffa7143809cabcf3f6b45916ad))
* **sapp-127:** updated kc integration ([#29](https://github.com/selfidhq/siwys-js/issues/29)) ([9952b0c](https://github.com/selfidhq/siwys-js/commit/9952b0cb2a281ffcd523e2864cb2aba18d833123))
* **sapp-127:** updated kc integration ([#30](https://github.com/selfidhq/siwys-js/issues/30)) ([b6c452a](https://github.com/selfidhq/siwys-js/commit/b6c452a875947299cfa24e06224175aded0a0655))
* **sapp-127:** updated kc versions, prepare to support challenge specifics schemas/issuers ([#28](https://github.com/selfidhq/siwys-js/issues/28)) ([e647b55](https://github.com/selfidhq/siwys-js/commit/e647b5587b20261367e5703d6136a4575f85de43))
* **sapp-127:** updating [@mdip](https://github.com/mdip) versions ([#31](https://github.com/selfidhq/siwys-js/issues/31)) ([5f3db2e](https://github.com/selfidhq/siwys-js/commit/5f3db2e069c576b69b951cf22f1ad53f965159cd))
* **sapp-1291:** open browser extension from sdk ([#96](https://github.com/selfidhq/siwys-js/issues/96)) ([7a72f04](https://github.com/selfidhq/siwys-js/commit/7a72f049fb09b5e19474e4e12bf00c5a1ef65586)), closes [#98](https://github.com/selfidhq/siwys-js/issues/98) [#100](https://github.com/selfidhq/siwys-js/issues/100)
* **sapp-192:** added support for create/attest molecule ([#37](https://github.com/selfidhq/siwys-js/issues/37)) ([dd97058](https://github.com/selfidhq/siwys-js/commit/dd97058ae564e6a93c4af75bc25bd2585bb8f79f))
* **SAPP-219:** added update schema fn ([#40](https://github.com/selfidhq/siwys-js/issues/40)) ([51dd7c9](https://github.com/selfidhq/siwys-js/commit/51dd7c9e358f786b7835b6e63f9778a37ceeb830))
* **SAPP-221:** updating Keymaster class to support mobile integration ([#38](https://github.com/selfidhq/siwys-js/issues/38)) ([dc565c1](https://github.com/selfidhq/siwys-js/commit/dc565c12ac8fd0754c9168406a4e59a2dad35993))
* **SAPP-281:** update to node 22 ([#41](https://github.com/selfidhq/siwys-js/issues/41)) ([669afc0](https://github.com/selfidhq/siwys-js/commit/669afc080728ca12a7f0cbe7124a817d971625db))
* **SAPP-281:** update to node 22 ([#42](https://github.com/selfidhq/siwys-js/issues/42)) ([c2e7e80](https://github.com/selfidhq/siwys-js/commit/c2e7e80101083ab41e6e25c202b27760760d7e01))
* **SAPP-310:** updated mdip v1.1.3 ([#39](https://github.com/selfidhq/siwys-js/issues/39)) ([970ef8d](https://github.com/selfidhq/siwys-js/commit/970ef8d79ed435310de62e39b49db8f644865304))
* **sapp1127:** publish challenge receipt ([#90](https://github.com/selfidhq/siwys-js/issues/90)) ([3660409](https://github.com/selfidhq/siwys-js/commit/36604094d83b5e075ca268a66c4db1cf52fad69a))
* unit test for pkgs ([#79](https://github.com/selfidhq/siwys-js/issues/79)) ([80a1b47](https://github.com/selfidhq/siwys-js/commit/80a1b4780e549431c72dc0d536a48c6a536a508a))
* update gatekeeper client ([#50](https://github.com/selfidhq/siwys-js/issues/50)) ([d9282ef](https://github.com/selfidhq/siwys-js/commit/d9282efc31dcb2949dd8ae82be75d99accaeb1cf))
* update gatekeeper rn client ([#52](https://github.com/selfidhq/siwys-js/issues/52)) ([c709f07](https://github.com/selfidhq/siwys-js/commit/c709f07d0cab8b4f112bbaa916620ea7e2991088))
* update mdip keymaster 1.3.2 ([#51](https://github.com/selfidhq/siwys-js/issues/51)) ([3837503](https://github.com/selfidhq/siwys-js/commit/3837503ce8f7e3b39a90d0cd3f6b8c5734c2ea55))
* update to latest mdip ([#47](https://github.com/selfidhq/siwys-js/issues/47)) ([e71dc05](https://github.com/selfidhq/siwys-js/commit/e71dc05f1b055a2a53831aa0efc40f16c6124253))
* update to latest mdip 1.3.1 ([#48](https://github.com/selfidhq/siwys-js/issues/48)) ([be205df](https://github.com/selfidhq/siwys-js/commit/be205df7fe18810025bfb62743b52db01e41b3dc))
* updating mdip packages to 1.2.1 ([#45](https://github.com/selfidhq/siwys-js/issues/45)) ([c1d9305](https://github.com/selfidhq/siwys-js/commit/c1d93056d54c11fda5b56ba1d220a7df6b54c123))


### BREAKING CHANGES

* **sapp-1241:** property is required by SDK, will throw error if not provided





# [0.40.0](https://github.com/selfidhq/siwys-js/compare/@yourself_id/siwys-api-js@0.36.0...@yourself_id/siwys-api-js@0.40.0) (2026-12-03)


### Bug Fixes

* align default gatekeeper port to 4224 ([#99](https://github.com/selfidhq/siwys-js/issues/99)) ([b2fefbb](https://github.com/selfidhq/siwys-js/commit/b2fefbb2454190e3e13ae2b6b52be93442d5fe56))


### Features

* **api-js,react-native:** support accepted attesters in createChallenge ([#107](https://github.com/selfidhq/siwys-js/issues/107)) ([faa6557](https://github.com/selfidhq/siwys-js/commit/faa65574a44b4fe1a29d4a2d4cc2a37f547a0a4d))
* **sapp-1291:** open browser extension from sdk ([#96](https://github.com/selfidhq/siwys-js/issues/96)) ([7a72f04](https://github.com/selfidhq/siwys-js/commit/7a72f049fb09b5e19474e4e12bf00c5a1ef65586)), closes [#98](https://github.com/selfidhq/siwys-js/issues/98) [#100](https://github.com/selfidhq/siwys-js/issues/100)





# [0.39.0](https://github.com/selfidhq/siwys-js/compare/@yourself_id/siwys-api-js@0.36.0...@yourself_id/siwys-api-js@0.39.0) (2026-12-02)


### Bug Fixes

* align default gatekeeper port to 4224 ([#99](https://github.com/selfidhq/siwys-js/issues/99)) ([b2fefbb](https://github.com/selfidhq/siwys-js/commit/b2fefbb2454190e3e13ae2b6b52be93442d5fe56))


### Features

* **api-js,react-native:** support accepted attesters in createChallenge ([#107](https://github.com/selfidhq/siwys-js/issues/107)) ([faa6557](https://github.com/selfidhq/siwys-js/commit/faa65574a44b4fe1a29d4a2d4cc2a37f547a0a4d))
* **sapp-1291:** open browser extension from sdk ([#96](https://github.com/selfidhq/siwys-js/issues/96)) ([7a72f04](https://github.com/selfidhq/siwys-js/commit/7a72f049fb09b5e19474e4e12bf00c5a1ef65586)), closes [#98](https://github.com/selfidhq/siwys-js/issues/98) [#100](https://github.com/selfidhq/siwys-js/issues/100)





# [0.38.0](https://github.com/selfidhq/siwys-js/compare/@yourself_id/siwys-api-js@0.36.0...@yourself_id/siwys-api-js@0.38.0) (2026-11-17)


### Bug Fixes

* align default gatekeeper port to 4224 ([#99](https://github.com/selfidhq/siwys-js/issues/99)) ([b2fefbb](https://github.com/selfidhq/siwys-js/commit/b2fefbb2454190e3e13ae2b6b52be93442d5fe56))


### Features

* **api-js,react-native:** support accepted attesters in createChallenge ([#107](https://github.com/selfidhq/siwys-js/issues/107)) ([faa6557](https://github.com/selfidhq/siwys-js/commit/faa65574a44b4fe1a29d4a2d4cc2a37f547a0a4d))
* **sapp-1291:** open browser extension from sdk ([#96](https://github.com/selfidhq/siwys-js/issues/96)) ([7a72f04](https://github.com/selfidhq/siwys-js/commit/7a72f049fb09b5e19474e4e12bf00c5a1ef65586)), closes [#98](https://github.com/selfidhq/siwys-js/issues/98) [#100](https://github.com/selfidhq/siwys-js/issues/100)





# [0.37.0](https://github.com/selfidhq/siwys-js/compare/@yourself_id/siwys-api-js@0.36.0...@yourself_id/siwys-api-js@0.37.0) (2026-10-22)


### Bug Fixes

* align default gatekeeper port to 4224 ([#99](https://github.com/selfidhq/siwys-js/issues/99)) ([b2fefbb](https://github.com/selfidhq/siwys-js/commit/b2fefbb2454190e3e13ae2b6b52be93442d5fe56))


### Features

* **sapp-1291:** open browser extension from sdk ([#96](https://github.com/selfidhq/siwys-js/issues/96)) ([7a72f04](https://github.com/selfidhq/siwys-js/commit/7a72f049fb09b5e19474e4e12bf00c5a1ef65586)), closes [#98](https://github.com/selfidhq/siwys-js/issues/98) [#100](https://github.com/selfidhq/siwys-js/issues/100)





# [0.36.0](https://github.com/selfidhq/siwys-js/compare/@yourself_id/siwys-api-js@0.35.0...@yourself_id/siwys-api-js@0.36.0) (2026-09-16)


### Features

* add unpublishCredential to keymaster SDK packages ([#95](https://github.com/selfidhq/siwys-js/issues/95)) ([9bff448](https://github.com/selfidhq/siwys-js/commit/9bff4480c69f1c29166dd20813bf6d3527b8f0cb))





# [0.35.0](https://github.com/selfidhq/siwys-js/compare/@yourself_id/siwys-api-js@0.34.1...@yourself_id/siwys-api-js@0.35.0) (2026-09-02)


### Features

* **sapp-1241:** update Keymaster 2.2.0 ([#94](https://github.com/selfidhq/siwys-js/issues/94)) ([bbd7686](https://github.com/selfidhq/siwys-js/commit/bbd76868b356c3d3fcd72331bcf35c091e8e4114))


### BREAKING CHANGES

* **sapp-1241:** property is required by SDK, will throw error if not provided





## [0.34.1](https://github.com/selfidhq/siwys-js/compare/@yourself_id/siwys-api-js@0.34.0...@yourself_id/siwys-api-js@0.34.1) (2026-08-11)

**Note:** Version bump only for package @yourself_id/siwys-api-js





# [0.34.0](https://github.com/selfidhq/siwys-js/compare/@yourself_id/siwys-api-js@0.33.1...@yourself_id/siwys-api-js@0.34.0) (2026-07-01)


### Features

* **sapp1127:** publish challenge receipt ([#90](https://github.com/selfidhq/siwys-js/issues/90)) ([3660409](https://github.com/selfidhq/siwys-js/commit/36604094d83b5e075ca268a66c4db1cf52fad69a))





## [0.33.1](https://github.com/selfidhq/siwys-js/compare/@yourself_id/siwys-api-js@0.33.0...@yourself_id/siwys-api-js@0.33.1) (2026-04-08)

**Note:** Version bump only for package @yourself_id/siwys-api-js





# 0.33.0 (2026-02-12)


### Features

* update cys/siwys demo ([#80](https://github.com/selfidhq/siwys-js/issues/80)) ([e41651a](https://github.com/selfidhq/siwys-js/commit/e41651a187bdce8e675e26522e42e8084107a714))





# 0.32.0 (2026-02-09)


### Features

* unit test for pkgs ([#79](https://github.com/selfidhq/siwys-js/issues/79)) ([80a1b47](https://github.com/selfidhq/siwys-js/commit/80a1b4780e549431c72dc0d536a48c6a536a508a))





## 0.31.1 (2026-02-06)

**Note:** Version bump only for package @yourself_id/siwys-api-js





# 0.31.0 (2026-02-05)


### Features

* added optional wallet parameter to backup wallet method ([#77](https://github.com/selfidhq/siwys-js/issues/77)) ([60faff6](https://github.com/selfidhq/siwys-js/commit/60faff61883ea7c366b00fbe5dcf7d93798f6433))





## 0.30.5 (2026-01-28)

**Note:** Version bump only for package @yourself_id/siwys-api-js





## 0.30.4 (2026-01-28)

**Note:** Version bump only for package @yourself_id/siwys-api-js





## 0.30.3 (2026-01-28)

**Note:** Version bump only for package @yourself_id/siwys-api-js





## 0.30.2 (2026-01-20)

**Note:** Version bump only for package @yourself_id/siwys-api-js





## 0.30.1 (2026-01-16)

**Note:** Version bump only for package @yourself_id/siwys-api-js





# 0.30.0 (2026-01-16)


### Features

* account for encrypted wallet ([#71](https://github.com/selfidhq/siwys-js/issues/71)) ([5a930f6](https://github.com/selfidhq/siwys-js/commit/5a930f6c58723ee1296ff99dd1325e7a956e12fc))





# 0.29.0 (2025-12-21)


### Features

* **sapp858:** add the loadWallet and saveWallet functions from Keymaster ([#69](https://github.com/selfidhq/siwys-js/issues/69)) ([737c4ec](https://github.com/selfidhq/siwys-js/commit/737c4ecc7030560d56e87374f47a8e5576a0a52c))





## 0.28.6 (2025-12-19)

**Note:** Version bump only for package @yourself_id/siwys-api-js





## 0.28.5 (2025-12-19)

**Note:** Version bump only for package @yourself_id/siwys-api-js





## 0.28.4 (2025-12-18)

**Note:** Version bump only for package @yourself_id/siwys-api-js





## 0.28.3 (2025-12-18)

**Note:** Version bump only for package @yourself_id/siwys-api-js





## 0.28.2 (2025-12-17)

**Note:** Version bump only for package @yourself_id/siwys-api-js





## 0.28.1 (2025-12-12)

**Note:** Version bump only for package @yourself_id/siwys-api-js





# 0.28.0 (2025-11-27)


### Features

* added private gatekepeer instance to siwys-js api ([#58](https://github.com/selfidhq/siwys-js/issues/58)) ([73b0475](https://github.com/selfidhq/siwys-js/commit/73b047506d39b7b5ce97f0af818006c440c96337))





# 0.27.0 (2025-11-06)


### Features

* make addCustomHeader and removeCustomHeader static methods ([#57](https://github.com/selfidhq/siwys-js/issues/57)) ([4654995](https://github.com/selfidhq/siwys-js/commit/4654995e735f3353866d94e3cd353fcaee20f1e4))





# 0.26.0 (2025-11-05)


### Features

* save gatekeeper instance for future use cases ([#56](https://github.com/selfidhq/siwys-js/issues/56)) ([fc26092](https://github.com/selfidhq/siwys-js/commit/fc260928f76493d8d7efa996e1b35488ca5d8385))





# 0.25.0 (2025-11-04)


### Features

* added add and remove custom header ([#55](https://github.com/selfidhq/siwys-js/issues/55)) ([9201d1c](https://github.com/selfidhq/siwys-js/commit/9201d1cda426b5afefe53381e4d554f98fa9ac92))





# 0.24.0 (2025-10-24)


### Features

* add showLogo and showInstructions props to SignInWithYourSelf ([#54](https://github.com/selfidhq/siwys-js/issues/54)) ([de5251f](https://github.com/selfidhq/siwys-js/commit/de5251f4c05a1c1cb4ad7039fd78a8f49830a831))





# 0.23.0 (2025-10-13)


### Features

* update gatekeeper rn client ([#52](https://github.com/selfidhq/siwys-js/issues/52)) ([c709f07](https://github.com/selfidhq/siwys-js/commit/c709f07d0cab8b4f112bbaa916620ea7e2991088))





# 0.22.0 (2025-10-03)


### Features

* update mdip keymaster 1.3.2 ([#51](https://github.com/selfidhq/siwys-js/issues/51)) ([3837503](https://github.com/selfidhq/siwys-js/commit/3837503ce8f7e3b39a90d0cd3f6b8c5734c2ea55))





# 0.21.0 (2025-10-02)


### Features

* update gatekeeper client ([#50](https://github.com/selfidhq/siwys-js/issues/50)) ([d9282ef](https://github.com/selfidhq/siwys-js/commit/d9282efc31dcb2949dd8ae82be75d99accaeb1cf))





# 0.20.0 (2025-10-01)


### Features

* update to latest mdip 1.3.1 ([#48](https://github.com/selfidhq/siwys-js/issues/48)) ([be205df](https://github.com/selfidhq/siwys-js/commit/be205df7fe18810025bfb62743b52db01e41b3dc))





# 0.19.0 (2025-09-30)


### Features

* update to latest mdip ([#47](https://github.com/selfidhq/siwys-js/issues/47)) ([e71dc05](https://github.com/selfidhq/siwys-js/commit/e71dc05f1b055a2a53831aa0efc40f16c6124253))





# 0.18.0 (2025-09-29)


### Features

* adding gatekepeer client for js sdk ([#46](https://github.com/selfidhq/siwys-js/issues/46)) ([0ad432a](https://github.com/selfidhq/siwys-js/commit/0ad432a702dc19991675351fed891cb90c48d697))





# 0.17.0 (2025-09-03)


### Features

* updating mdip packages to 1.2.1 ([#45](https://github.com/selfidhq/siwys-js/issues/45)) ([c1d9305](https://github.com/selfidhq/siwys-js/commit/c1d93056d54c11fda5b56ba1d220a7df6b54c123))





## 0.16.1 (2025-08-08)

**Note:** Version bump only for package @yourself_id/siwys-api-js





# 0.16.0 (2025-06-25)


### Features

* **sapp-339:** making challenge base url configurable ([#43](https://github.com/selfidhq/siwys-js/issues/43)) ([3892cb8](https://github.com/selfidhq/siwys-js/commit/3892cb8b2fa1c29d283f4fe3f725070a66d6e39a))





# 0.15.0 (2025-06-11)


### Features

* **SAPP-281:** update to node 22 ([#42](https://github.com/selfidhq/siwys-js/issues/42)) ([c2e7e80](https://github.com/selfidhq/siwys-js/commit/c2e7e80101083ab41e6e25c202b27760760d7e01))





# 0.14.0 (2025-06-05)


### Features

* **SAPP-281:** update to node 22 ([#41](https://github.com/selfidhq/siwys-js/issues/41)) ([669afc0](https://github.com/selfidhq/siwys-js/commit/669afc080728ca12a7f0cbe7124a817d971625db))





# 0.13.0 (2025-05-29)


### Features

* **SAPP-219:** added update schema fn ([#40](https://github.com/selfidhq/siwys-js/issues/40)) ([51dd7c9](https://github.com/selfidhq/siwys-js/commit/51dd7c9e358f786b7835b6e63f9778a37ceeb830))





# 0.12.0 (2025-05-27)


### Features

* **SAPP-310:** updated mdip v1.1.3 ([#39](https://github.com/selfidhq/siwys-js/issues/39)) ([970ef8d](https://github.com/selfidhq/siwys-js/commit/970ef8d79ed435310de62e39b49db8f644865304))





# 0.11.0 (2025-05-20)


### Features

* **SAPP-221:** updating Keymaster class to support mobile integration ([#38](https://github.com/selfidhq/siwys-js/issues/38)) ([dc565c1](https://github.com/selfidhq/siwys-js/commit/dc565c12ac8fd0754c9168406a4e59a2dad35993))





# 0.10.0 (2025-04-30)


### Features

* **sapp-192:** added support for create/attest molecule ([#37](https://github.com/selfidhq/siwys-js/issues/37)) ([dd97058](https://github.com/selfidhq/siwys-js/commit/dd97058ae564e6a93c4af75bc25bd2585bb8f79f))





# 0.9.0 (2025-04-28)


### Features

* **sapp-189:** update styles for black theme ([#36](https://github.com/selfidhq/siwys-js/issues/36)) ([b9b94ea](https://github.com/selfidhq/siwys-js/commit/b9b94eab4c774171ed4a1633cc244e14f903d637))





# 0.8.0 (2025-04-28)


### Features

* **sapp-189:** update styles for black theme ([#35](https://github.com/selfidhq/siwys-js/issues/35)) ([b629990](https://github.com/selfidhq/siwys-js/commit/b6299907c98d4ce90b4b21d651a49987701ff3a1))





# 0.7.0 (2025-04-28)


### Features

* **sapp-189:** update styles for black theme ([#34](https://github.com/selfidhq/siwys-js/issues/34)) ([8b3c70b](https://github.com/selfidhq/siwys-js/commit/8b3c70b17ac053333f97d4c7b86fafc6d07e323e))





# 0.6.0 (2025-03-25)


### Features

* **sapp-159:** update siwys markup to match designs ([#33](https://github.com/selfidhq/siwys-js/issues/33)) ([84a017c](https://github.com/selfidhq/siwys-js/commit/84a017c5b969de596d6873fc8f587a0f980e6cb2))





# 0.5.0 (2025-03-06)


### Features

* **sapp-127:** added vp credential as verify response dto ([#32](https://github.com/selfidhq/siwys-js/issues/32)) ([6f91121](https://github.com/selfidhq/siwys-js/commit/6f91121ec864f1ffa7143809cabcf3f6b45916ad))





# 0.4.0 (2025-03-05)


### Features

* **sapp-127:** updating [@mdip](https://github.com/mdip) versions ([#31](https://github.com/selfidhq/siwys-js/issues/31)) ([5f3db2e](https://github.com/selfidhq/siwys-js/commit/5f3db2e069c576b69b951cf22f1ad53f965159cd))





# 0.3.0 (2025-02-27)


### Features

* **sapp-127:** updated kc integration ([#30](https://github.com/selfidhq/siwys-js/issues/30)) ([b6c452a](https://github.com/selfidhq/siwys-js/commit/b6c452a875947299cfa24e06224175aded0a0655))





# 0.2.0 (2025-02-27)


### Features

* **sapp-127:** updated kc integration ([#29](https://github.com/selfidhq/siwys-js/issues/29)) ([9952b0c](https://github.com/selfidhq/siwys-js/commit/9952b0cb2a281ffcd523e2864cb2aba18d833123))





# 0.1.0 (2025-02-27)


### Features

* **sapp-127:** updated kc versions, prepare to support challenge specifics schemas/issuers ([#28](https://github.com/selfidhq/siwys-js/issues/28)) ([e647b55](https://github.com/selfidhq/siwys-js/commit/e647b5587b20261367e5703d6136a4575f85de43))





## 0.0.15 (2025-01-21)


### Bug Fixes

* updating download links ([#27](https://github.com/selfidhq/siwys-js/issues/27)) ([af7ae64](https://github.com/selfidhq/siwys-js/commit/af7ae646f2dd2c7e2082ea118a57f9363da16974))





## 0.0.14 (2024-12-11)


### Bug Fixes

* **wallet:** remove nested challenge ([#25](https://github.com/selfidhq/siwys-js/issues/25)) ([804a195](https://github.com/selfidhq/siwys-js/commit/804a1959f2b03a668211cfbf52ca93d465e68f47))





## 0.0.13 (2024-12-10)

**Note:** Version bump only for package @yourself_id/siwys-api-js





## 0.0.12 (2024-12-09)

**Note:** Version bump only for package @yourself_id/siwys-api-js





## 0.0.11 (2024-12-09)

**Note:** Version bump only for package @yourself_id/siwys-api-js





## 0.0.10 (2024-12-03)


### Bug Fixes

* **keymaster:** update config and call provided loadWallet() on startup ([#17](https://github.com/selfidhq/siwys-js/issues/17)) ([b3cf5d1](https://github.com/selfidhq/siwys-js/commit/b3cf5d16d510358bb0a05b267605460f5bacc5a1))





## 0.0.9 (2024-11-25)


### Bug Fixes

* **challenge:** fix QR code logo URL initialization ([#15](https://github.com/selfidhq/siwys-js/issues/15)) ([14f6509](https://github.com/selfidhq/siwys-js/commit/14f6509480ff09c12b0ebd0502cb3a9289fb4bdf))





## 0.0.8 (2024-11-22)

**Note:** Version bump only for package @yourself_id/siwys-api-js





## 0.0.7 (2024-11-20)

**Note:** Version bump only for package @yourself_id/siwys-api-js





## 0.0.6 (2024-11-18)

**Note:** Version bump only for package @yourself_id/siwys-api-js





## 0.0.5 (2024-11-13)

**Note:** Version bump only for package @yourself_id/siwys-api-js





## 0.0.4 (2024-11-04)

**Note:** Version bump only for package @selfidhq/siwys-api-js





## 0.0.3 (2024-10-25)

**Note:** Version bump only for package @selfidhq/siwys-api-js





## 0.0.2 (2024-10-24)

**Note:** Version bump only for package @selfidhq/siwys-api-js





## 0.0.1 (2024-10-18)

**Note:** Version bump only for package @selfidhq/siwys-api-js
