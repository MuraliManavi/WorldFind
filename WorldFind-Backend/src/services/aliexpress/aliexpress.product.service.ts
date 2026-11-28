import { AliExpressProductAdapter } from './adapters/aliexpress.product.adapter';
import { ProductQueryFilter, PaginatedProductsResponse, WorldFindProduct } from '../../models/Product';
import { ProductNormalizer, RawAliExpressProduct } from '../product/product.normalizer';
import { AliExpressApiError, BadRequestError } from '../../utils/errors';
import { env } from '../../config/env';
import { logger } from '../../utils/logger';

const KNOWN_TRACKING_ID_PLACEHOLDERS = [
  'worldfind_default',
  'your_tracking_id',
  'your_tracking_id_here',
  'default_tracking_id',
  'trackingid',
  'test_tracking_id',
  'demo_tracking_id',
  'example_tracking_id',
];

export class AliExpressProductService {
  /**
   * Resolves optional tracking ID for product queries:
   * Returns trimmed legitimate tracking ID or undefined if missing/placeholder.
   */
  public static resolveTrackingId(trackingId?: string): string | undefined {
    if (!trackingId) return undefined;
    const trimmed = trackingId.trim();
    if (!trimmed || KNOWN_TRACKING_ID_PLACEHOLDERS.includes(trimmed.toLowerCase())) {
      return undefined;
    }
    return trimmed;
  }

  /**
   * Validates required tracking ID for affiliate link generation:
   * Throws BadRequestError if missing or placeholder.
   */
  public static requireTrackingId(trackingId?: string): string {
    const resolved = this.resolveTrackingId(trackingId);
    if (!resolved) {
      throw new BadRequestError(
        'A valid registered AliExpress Affiliate Tracking ID is required to generate affiliate links. Please set DEFAULT_TRACKING_ID in Render Environment Variables.'
      );
    }
    return resolved;
  }

  /**
   * Safe recursive product list and pagination extractor supporting all TOP/IOP response shapes
   */
  private static extractProductsAndPagination(payload: any): {
    products: RawAliExpressProduct[];
    totalCount: number;
    totalPages: number;
  } {
    if (!payload || typeof payload !== 'object') {
      return { products: [], totalCount: 0, totalPages: 1 };
    }

    // Resolve result container object
    const resultObj =
      payload.resp_result?.result ||
      payload.result?.resp_result ||
      payload.result ||
      payload.resp_result ||
      payload;

    const totalCount =
      resultObj.total_record_count ||
      payload.total_record_count ||
      payload.resp_result?.result?.total_record_count ||
      0;

    const totalPages =
      resultObj.total_page_no ||
      payload.total_page_no ||
      payload.resp_result?.result?.total_page_no ||
      1;

    // Resolve products container
    const productsContainer = resultObj.products || payload.products || resultObj;

    let rawList: RawAliExpressProduct[] = [];

    if (Array.isArray(productsContainer)) {
      rawList = productsContainer;
    } else if (productsContainer && typeof productsContainer === 'object') {
      if (Array.isArray(productsContainer.product)) {
        rawList = productsContainer.product;
      } else if (productsContainer.product && typeof productsContainer.product === 'object') {
        rawList = [productsContainer.product];
      } else if ('product_id' in productsContainer || 'target_product_id' in productsContainer) {
        rawList = [productsContainer];
      }
    }

    return { products: rawList, totalCount, totalPages };
  }

  /**
   * Query AliExpress products using aliexpress.affiliate.product.query with comprehensive multi-country & multi-keyword aggregation
   */
  public static async queryProducts(filter: ProductQueryFilter): Promise<PaginatedProductsResponse> {
    const shipToCountry = filter.shipToCountry || env.DEFAULT_SHIP_TO_COUNTRY;
    const targetCurrency = filter.targetCurrency || env.DEFAULT_TARGET_CURRENCY;
    const targetLanguage = filter.targetLanguage || env.DEFAULT_TARGET_LANGUAGE;
    const trackingId = this.resolveTrackingId(filter.trackingId || env.DEFAULT_TRACKING_ID);

    const pageSize = filter.pageSize || 50;
    const currentPage = filter.page || 1;

    let rawList: RawAliExpressProduct[] = [];
    let totalCount = 0;

    if (filter.keywords || filter.categoryIds || filter.shipToCountry) {
      // Specific targeted query for user search or filtered view
      const apiParams: Record<string, string | number | undefined> = {
        keywords: filter.keywords,
        category_ids: filter.categoryIds,
        min_sale_price: filter.minSalePrice,
        max_sale_price: filter.maxSalePrice,
        page_no: currentPage,
        page_size: pageSize,
        sort: filter.sort,
        target_currency: targetCurrency,
        target_language: targetLanguage,
        tracking_id: trackingId,
        promotion_name: filter.promotionName,
        ship_to_country: shipToCountry,
        delivery_days: filter.deliveryDays,
        platform_product_type: filter.platformProductType,
        fields: filter.fields || undefined,
      };

      logger.info(`[AliExpressProductService] Querying targeted AliExpress products:`, {
        keywords: filter.keywords || 'N/A',
        categoryIds: filter.categoryIds || 'N/A',
        shipToCountry,
        targetCurrency,
      });

      const response = await AliExpressProductAdapter.queryProducts<any>(apiParams);

      if (response?.resp_result?.resp_code && Number(response.resp_result.resp_code) !== 200) {
        const respCode = String(response.resp_result.resp_code);
        const respMsg = response.resp_result.resp_msg || 'AliExpress Open Platform returned non-200 response code';
        throw new AliExpressApiError(respMsg, respCode);
      }

      const extracted = this.extractProductsAndPagination(response);
      rawList = extracted.products;
      totalCount = extracted.totalCount;
    } else {
      // Comprehensive multi-country & multi-keyword broad catalog aggregation
      const trendingKeywords = [
        'phone', 'watch', 'shoes', 'bag', 'earbuds', 'fashion',
        'electronics', 'gadgets', 'home', 'beauty', 'toys', 'laptop',
        'camera', 'gaming', 'sports', 'fitness', 'decor', 'kitchen', 'jewelry',
        'sunglasses', 'backpack', 'sneakers', 'charger', 'led', 'audio'
      ];
      const targetCountries = ['IN', 'US', 'GB', 'CA', 'AU'];

      logger.info(`[AliExpressProductService] Aggregating comprehensive global catalog across ${targetCountries.length} countries and ${trendingKeywords.length} keywords...`);

      const promises: Promise<RawAliExpressProduct[]>[] = [];
      for (const country of targetCountries) {
        // Query top keywords in parallel per country to maximize global product variety
        for (const kw of trendingKeywords) {
          promises.push(
            (async () => {
              try {
                const params = {
                  keywords: kw,
                  page_no: 1,
                  page_size: 30,
                  target_currency: targetCurrency,
                  target_language: targetLanguage,
                  ship_to_country: country,
                  tracking_id: trackingId,
                };
                const resp = await AliExpressProductAdapter.queryProducts<any>(params);
                return this.extractProductsAndPagination(resp).products;
              } catch (e) {
                return [];
              }
            })()
          );
        }
      }

      const results = await Promise.all(promises);
      const seenIds = new Set<string>();
      for (const list of results) {
        for (const p of list) {
          const pid = String(p.product_id || p.target_product_id || '');
          if (pid && !seenIds.has(pid)) {
            seenIds.add(pid);
            rawList.push(p);
          }
        }
      }
      totalCount = rawList.length;
    }

    const totalPages = Math.ceil(totalCount / pageSize) || 1;
    const currentRecordCount = rawList.length;

    logger.info(`[AliExpressProductService] Global catalog fetch complete: totalProducts=${rawList.length}`);

    const normalizedProducts = ProductNormalizer.normalizeProductsList(rawList, shipToCountry);
    const hasNextPage = currentPage < totalPages || (totalCount > 0 && currentPage * pageSize < totalCount);

    return {
      products: normalizedProducts,
      pagination: {
        currentPage,
        pageSize,
        currentRecordCount,
        totalPages,
        totalCount: Math.max(totalCount, normalizedProducts.length),
        hasNextPage,
      },
    };
  }

  /**
   * Fetch details for a specific AliExpress product using aliexpress.affiliate.productdetail.get
   * with fallback to aliexpress.affiliate.product.query
   */
  public static async getProductDetail(
    productId: string,
    shipToCountry = env.DEFAULT_SHIP_TO_COUNTRY,
    targetCurrency = env.DEFAULT_TARGET_CURRENCY,
    targetLanguage = env.DEFAULT_TARGET_LANGUAGE,
    trackingId = env.DEFAULT_TRACKING_ID
  ): Promise<WorldFindProduct | null> {
    logger.info(`Fetching product details: productId=${productId}`);

    const resolvedTrackingId = this.resolveTrackingId(trackingId);

    // First try aliexpress.affiliate.productdetail.get
    try {
      const response = await AliExpressProductAdapter.getProductDetail<any>({
        product_ids: productId,
        target_currency: targetCurrency,
        target_language: targetLanguage,
        tracking_id: resolvedTrackingId,
        country: shipToCountry,
      });

      const { products: rawList } = this.extractProductsAndPagination(response);
      if (rawList.length > 0) {
        return ProductNormalizer.normalizeProduct(rawList[0], shipToCountry);
      }
    } catch (err) {
      logger.warn(`getProductDetail via productdetail.get failed/unsupported, trying product.query fallback for productId=${productId}:`, err);
    }

    // Fallback via aliexpress.affiliate.product.query with product_ids parameter
    try {
      const response = await AliExpressProductAdapter.queryProducts<any>({
        product_ids: productId,
        target_currency: targetCurrency,
        target_language: targetLanguage,
        tracking_id: resolvedTrackingId,
        ship_to_country: shipToCountry,
      });

      const { products: rawList } = this.extractProductsAndPagination(response);
      if (rawList.length > 0) {
        return ProductNormalizer.normalizeProduct(rawList[0], shipToCountry);
      }
    } catch (err) {
      logger.error(`Fallback product.query failed for productId=${productId}:`, err);
    }

    return null;
  }

  /**
   * Generate affiliate tracking links using aliexpress.affiliate.link.generate
   */
  public static async generateAffiliateLinks(
    sourceUrls: string[],
    promotionLinkType = 0,
    trackingId = env.DEFAULT_TRACKING_ID
  ): Promise<Array<{ sourceUrl: string; promotionUrl: string }>> {
    logger.info(`Generating affiliate links for ${sourceUrls.length} URL(s)`);

    const validTrackingId = this.requireTrackingId(trackingId);

    const response = await AliExpressProductAdapter.generateAffiliateLinks<{
      resp_result?: {
        result?: {
          promotion_links?: {
            promotion_link?: Array<{ source_value: string; promotion_link: string }>;
          };
        };
      };
    }>({
      promotion_link_type: promotionLinkType,
      source_values: sourceUrls.join(','),
      tracking_id: validTrackingId,
    });

    const links = response.resp_result?.result?.promotion_links?.promotion_link || [];
    return links.map((l) => ({
      sourceUrl: l.source_value,
      promotionUrl: l.promotion_link,
    }));
  }

  /**
   * Fetch AliExpress affiliate categories using aliexpress.affiliate.category.get
   */
  public static async getCategories(categoryId?: string): Promise<Array<{ id: string; name: string; parentId?: string }>> {
    logger.info(`Fetching categories, parent categoryId=${categoryId || 'root'}`);

    const params: Record<string, string> = {};
    if (categoryId) {
      params.category_id = categoryId;
    }

    const response = await AliExpressProductAdapter.getCategories<{
      resp_result?: {
        result?: {
          categories?: {
            category?: Array<{
              category_id: number | string;
              category_name: string;
              parent_category_id?: number | string;
            }>;
          };
        };
      };
    }>(params);

    const catList = response.resp_result?.result?.categories?.category || [];
    return catList.map((c) => ({
      id: String(c.category_id),
      name: c.category_name,
      parentId: c.parent_category_id ? String(c.parent_category_id) : undefined,
    }));
  }
}
