// SPDX-License-Identifier: LicenseRef-Velora-Proprietary-2.0
/*
 * Copyright (c) 2026 Omid Teimory. All Rights Reserved.
 *
 * PROPRIETARY SOURCE-AVAILABLE SOFTWARE — NOT OPEN SOURCE.
 * Permission to view, clone, or compile this file is granted strictly on the
 * condition precedent of full compliance with the root ./LICENSE file.
 * Copying snippets, modifying, creating derivative works, redistributing,
 * commercial/SaaS use, and AI/ML training (reserved under EU Directive
 * 2019/790 Art. 4(3) and § 42h(6) Austrian UrhG) are strictly prohibited.
 * Removal or alteration of this notice violates 17 U.S.C. § 1202 and § 90d UrhG.
 */

const { validateBody } = require("./common");
const {
  storeOwnerRegisterSchema,
  storeOwnerLoginSchema,
  refreshSchema,
  passwordResetRequestSchema,
  passwordResetConfirmSchema,
  tokenOnlySchema,
  emailOnlySchema,
} = require("../../validation");

module.exports = {
  validateCreateStoreOwner: validateBody(storeOwnerRegisterSchema),
  validateStoreOwnerLogin: validateBody(storeOwnerLoginSchema),
  validateRefreshStoreOwnerToken: validateBody(refreshSchema),
  validateRequestStoreOwnerEmailVerification: validateBody(emailOnlySchema),
  validateConfirmStoreOwnerEmailVerification: validateBody(tokenOnlySchema),
  validateRequestStoreOwnerPasswordReset: validateBody(passwordResetRequestSchema),
  validateConfirmStoreOwnerPasswordReset: validateBody(passwordResetConfirmSchema),
};
