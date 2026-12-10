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

const Order = require('../model/Order');
const Product = require('../model/Product');
const BaseService = require('./BaseService');
const { createHttpError } = require('../utils/httpError');

const DEFAULT_SHIPPING_FEE = 5;
const TAX_RATE = 0.0832;

function roundCurrency(amount) {
	return Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
}

module.exports = new (class OrderService extends BaseService {
	async _buildOrderItems(items = []) {
		const productIds = items.map((item) => item.productId);
		const products = await Product.find({ _id: { $in: productIds } }).lean();
		const productMap = new Map(
			products.map((product) => [String(product._id), product]),
		);

		const normalizedItems = [];
		let subtotal = 0;

		for (const item of items) {
			const product = productMap.get(String(item.productId));

			if (!product) {
				throw createHttpError(404, 'Product not found in order');
			}

			const unitPrice =
				typeof product.newPrice === 'number' && product.newPrice > 0
					? product.newPrice
					: product.price;

			const normalizedItem = {
				productId: product._id,
				name: product.name,
				image: product.imageUrl || product.image,
				selectedColor: item.selectedColor || '',
				selectedSize: item.selectedSize || '',
				quantity: item.quantity || 1,
				oldPrice: product.oldPrice ?? product.price,
				newPrice: unitPrice,
				discount: product.discount || '',
			};

			subtotal += normalizedItem.newPrice * normalizedItem.quantity;
			normalizedItems.push(normalizedItem);
		}

		return { normalizedItems, subtotal };
	}

	async createOrder({ userId, guestEmail, items, currency = 'USD', addressSnapshot }) {
		const { normalizedItems, subtotal } = await this._buildOrderItems(items);
		const shippingAmount = normalizedItems.length ? DEFAULT_SHIPPING_FEE : 0;
		const taxAmount = normalizedItems.length ? roundCurrency(subtotal * TAX_RATE) : 0;

		return this.createObject({
			userId,
			guestEmail: guestEmail || null,
			items: normalizedItems,
			subtotal,
			shipping: shippingAmount,
			tax: taxAmount,
			total: roundCurrency(subtotal + shippingAmount + taxAmount),
			currency: currency.toUpperCase(),
			addressSnapshot,
		});
	}

	async listOrdersByUser({ userId, guestEmail }) {
		const filter = { userId };

		if (guestEmail) {
			filter.guestEmail = guestEmail;
		}

		return this.model.find(filter).sort({ createdAt: -1 });
	}

	async updateOrderStatus(id, { paymentStatus, orderStatus, userId }) {
		const update = {};

		if (paymentStatus) {
			update.paymentStatus = paymentStatus;
		}

		if (orderStatus) {
			update.orderStatus = orderStatus;
		}

		const filter = { _id: id };

		if (userId) {
			filter.userId = userId;
		}

		return this.update(filter, update);
	}
})(Order);
