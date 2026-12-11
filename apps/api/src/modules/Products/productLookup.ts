import { Product, type IProduct } from './product.model';
import { HttpException } from '../../core/error-handlers/httpException';

/** Box type code stored on leads/jobs for a product from the Products section. */
export function boxTypeCodeForProduct(product: Pick<IProduct, 'model' | 'slug'>): string {
  return (product.model || product.slug || '').trim();
}

/** Load an active product by slug (the Products section is the only product source). */
export async function requireActiveProduct(slug: string): Promise<IProduct> {
  const clean = String(slug || '').trim();
  if (!clean) throw new HttpException(400, 'product_required', 'Select a product');
  const product = await Product.findOne({ slug: clean, status: true });
  if (!product) {
    throw new HttpException(400, 'product_not_found', 'Selected product is not available');
  }
  return product;
}
