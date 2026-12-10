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

// © 2026 Omid Teimory. All rights reserved.
// Signature: OmidTeimory-2026
"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo } from "react";
import { useDispatch } from "react-redux";
import { addItem } from "@/app/redux/slice/BasketSlice";
import { fetchProducts } from "@/app/features/catalog/services/catalog-service";
import { useHandleApi } from "@/app/lib/function";

function normalizeProduct(item) {
  return {
    ...item,
    id: item._id || item.id,
    image: item.imageUrl || item.image,
    newPrice: item.newPrice ?? item.price,
    oldPrice: item.oldPrice ?? item.price,
  };
}

export default function DealsPreview() {
  const dispatch = useDispatch();
  const router = useRouter();
  const apiFn = useCallback(() => fetchProducts({ isNew: true }), []);
  const { dataList } = useHandleApi(apiFn);
  const preview = useMemo(() => dataList.slice(0, 8), [dataList]);

  const shopNow = useCallback(
    (item) => {
      if (!item) return;

      const product = normalizeProduct(item);
      dispatch(
        addItem({
          ...product,
          selectedColor: "black",
          selectedSize: "M",
        })
      );
      router.push("/order");
    },
    [dispatch, router]
  );

  return (
    <section className="bg-orange-100 px-4 py-8 sm:px-6 lg:px-16">
      <div className="w-full">
        <div className="mb-6">
          <h2 className="text-4xl font-bold text-amber-950 mb-2">Exclusive Deals</h2>
          <p className="text-lg text-amber-800">
            Discover our latest collection with unbeatable discounts
          </p>
        </div>
        <div className="grid gap-6 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {preview.map((item) => {
            const product = normalizeProduct(item);

            return (
              <div
                key={product.id}
                className="overflow-hidden rounded-xl border-2 border-amber-950 bg-orange-200 shadow-md transition-transform hover:scale-[1.02] hover:shadow-xl"
              >
                <Link href={`/products/${product.id}`}>
                  <div className="relative h-56 w-full">
                    <Image
                      src={product.image}
                      alt={product.name}
                      fill
                      unoptimized
                      loading="lazy"
                      sizes="(min-width: 1024px) 25vw, 50vw"
                      className="object-cover"
                    />

                    {product.discount ? (
                      <span className="absolute left-3 top-3 rounded-md bg-amber-950 px-3 py-1 text-sm font-semibold text-white shadow">
                        {product.discount}
                      </span>
                    ) : null}
                  </div>
                </Link>

                <div className="p-5">
                  <h3 className="truncate text-lg font-semibold text-amber-950">{product.name}</h3>

                  <div className="mt-2 flex items-center space-x-3">
                    <span className="text-lg font-bold text-amber-950">${product.newPrice}</span>
                    <span className="text-sm text-amber-800 line-through">${product.oldPrice}</span>
                  </div>

                  <button
                    onClick={() => shopNow(product)}
                    aria-label={`Buy ${product.name}`}
                    className="mt-4 w-full rounded-lg bg-amber-950 px-4 py-2 text-sm font-semibold text-white shadow transition hover:bg-amber-800"
                  >
                    Shop Now
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
