import { useState, useEffect } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { AdminRoute } from '../../components/ProtectedRoute';
import AdminLayout, { AdminPageHeader } from '../../components/Admin/AdminLayout';
import { api } from '../../api.js';
import toastService from '../../utils/toast';
import ImageUpload from '../../components/ImageUpload';
import { getImageSrc } from '../../utils/images';
import { formatPrice } from '../../components/UI/Icons';
import type { AdminProductsResponse } from '@twinkle-hearts/shared';

type Product = AdminProductsResponse['data']['products'][number];

function AdminProducts() {
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Track new files to upload and existing images separately
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const [existingImages, setExistingImages] = useState<string[]>([]);
  const [isUploadingImages, setIsUploadingImages] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    description: '',
    price: '',
    productType: 'card' as 'card' | 'service',
    isActive: true,
  });

  useEffect(() => {
    const debounce = setTimeout(() => {
      fetchProducts();
    }, 400);
    return () => clearTimeout(debounce);
  }, [searchTerm, page]);

  const fetchProducts = async () => {
    setIsLoading(true);
    try {
      const result = await api.admin.products.list({ page, limit: 20, search: searchTerm || undefined });
      setProducts(result.data?.products || []);
      setPagination(result.data?.pagination || { page: 1, limit: 20, total: 0, totalPages: 0 });
    } catch (error) {
      toastService.error('Failed to load products');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const loadingToast = toastService.loading(
      newFiles.length > 0
        ? 'Uploading images...'
        : (editingProduct ? 'Updating product...' : 'Creating product...')
    );

    try {
      let uploadedUrls: string[] = [];
      if (newFiles.length > 0) {
        setIsUploadingImages(true);
        toastService.dismiss(loadingToast);
        toastService.loading('Uploading images...');

        const formData = new FormData();
        newFiles.forEach((file) => formData.append('images', file));
        const uploadResult = await api.admin.products.upload(formData);
        uploadedUrls = uploadResult.data.urls;
        setIsUploadingImages(false);
      }

      const allImages = [...existingImages, ...uploadedUrls];

      toastService.dismiss(loadingToast);
      const action = editingProduct ? 'Updating' : 'Creating';
      toastService.loading(`${action} product...`);

      const payload = {
        name: formData.name,
        description: formData.description,
        price: parseFloat(formData.price),
        productType: formData.productType,
        images: allImages,
        isActive: formData.isActive,
      };

      if (editingProduct) {
        await api.admin.products.update(editingProduct.id, payload);
      } else {
        await api.admin.products.create(payload);
      }

      toastService.dismiss(loadingToast);
      toastService.success(editingProduct ? 'Product updated successfully' : 'Product created successfully');

      fetchProducts();
      closeForm();
    } catch (error) {
      toastService.dismiss(loadingToast);
      toastService.error(error instanceof Error ? error.message : 'Failed to save product');
    } finally {
      setIsUploadingImages(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (deleteConfirmId !== id) {
      setDeleteConfirmId(id);
      return;
    }
    setDeleteConfirmId(null);
    const loadingToast = toastService.loading('Deleting product...');

    try {
      await api.admin.products.delete(id);
      toastService.dismiss(loadingToast);
      toastService.success('Product deleted');
      fetchProducts();
    } catch (error) {
      toastService.dismiss(loadingToast);
      const errorMsg = error instanceof Error ? error.message : 'Failed to delete product';
      if (errorMsg.includes('restrict') || errorMsg.includes('orders')) {
        toastService.error('Cannot delete product that has orders');
      } else {
        toastService.error('Failed to delete product');
      }
    }
  };

  const handleEdit = (product: Product) => {
    setFormData({
      name: product.name,
      description: product.description,
      price: product.price.toString(),
      productType: product.productType,
      isActive: product.isActive,
    });
    setExistingImages(product.images);
    setNewFiles([]);
    setEditingProduct(product);
    setIsFormOpen(true);
  };

  const resetForm = () => {
    setFormData({
      name: '',
      description: '',
      price: '',
      productType: 'card' as 'card' | 'service',
      isActive: true,
    });
    setExistingImages([]);
    setNewFiles([]);
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingProduct(null);
    resetForm();
  };

  const openCreate = () => {
    resetForm();
    setEditingProduct(null);
    setIsFormOpen(true);
  };

  const handleNewFilesChange = (files: File[]) => {
    setNewFiles(files);
  };

  const handleExistingImagesChange = (images: string[]) => {
    setExistingImages(images);
  };

  const search = (term: string) => {
    setSearchTerm(term);
    setPage(1);
  };

  return (
    <AdminLayout>
      <AdminPageHeader
        title="Products"
        subtitle={`${pagination.total} product${pagination.total === 1 ? '' : 's'} in the catalogue.`}
        actions={
          <button
            onClick={() => (isFormOpen ? closeForm() : openCreate())}
            className="btn-primary inline-flex items-center gap-2"
          >
            {isFormOpen ? <X size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
            {isFormOpen ? 'Close' : 'Add Product'}
          </button>
        }
      />

      <div className="card p-4 mb-6">
        <div className="flex gap-2">
          <input
            type="text"
            placeholder="Search products..."
            value={searchTerm}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') fetchProducts();
            }}
            aria-label="Search products"
            className="input-field flex-1"
          />
          <button onClick={() => fetchProducts()} className="btn-dark shrink-0">
            Search
          </button>
        </div>
      </div>

      <div className="sheet overflow-hidden">
        <div className="overflow-x-auto">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Type</th>
                <th>Price</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                [...Array(5)].map((_, i) => (
                  <tr key={i} className="animate-pulse" aria-hidden="true">
                    <td><div className="h-10 w-40 bg-twinkle-mist/30 rounded" /></td>
                    <td><div className="h-4 w-20 bg-twinkle-mist/30 rounded" /></td>
                    <td><div className="h-4 w-16 bg-twinkle-mist/30 rounded" /></td>
                    <td><div className="h-5 w-16 bg-twinkle-mist/30 rounded-full" /></td>
                    <td><div className="h-4 w-24 bg-twinkle-mist/30 rounded" /></td>
                  </tr>
                ))
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-twinkle-ink/40">
                    No products found
                  </td>
                </tr>
              ) : (
                products.map((product) => (
                  <tr key={product.id}>
                    <td>
                      <div className="flex items-center min-w-0">
                        {product.images[0] && (
                          <img
                            src={getImageSrc(product.images[0])}
                            alt={product.name}
                            className="w-10 h-10 rounded-xl object-cover mr-3 shrink-0"
                          />
                        )}
                        <span className="text-sm font-medium text-twinkle-ink truncate">{product.name}</span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap text-sm text-twinkle-ink/50">
                      {product.productType === 'service' ? 'Rangoli service' : 'Greeting card'}
                    </td>
                    <td className="whitespace-nowrap text-sm font-medium text-twinkle-ink tabular-nums">
                      {formatPrice(product.price)}
                    </td>
                    <td className="whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleEdit(product)}
                        title={product.isActive ? 'Active — click to edit' : 'Inactive — click to edit'}
                        className={`badge ${product.isActive ? 'badge-teal' : 'badge-gray'}`}
                      >
                        {product.isActive ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="whitespace-nowrap text-sm">
                      <button
                        onClick={() => handleEdit(product)}
                        aria-label={`Edit ${product.name}`}
                        className="inline-flex items-center gap-1 text-twinkle-ink hover:text-twinkle-rose font-medium mr-4 transition-colors active:scale-95"
                      >
                        <Pencil size={14} aria-hidden="true" /> Edit
                      </button>
                      <button
                        onClick={() => handleDelete(product.id)}
                        onBlur={() => setDeleteConfirmId(null)}
                        aria-label={deleteConfirmId === product.id ? `Confirm delete ${product.name}` : `Delete ${product.name}`}
                        className={`inline-flex items-center gap-1 font-medium transition-colors active:scale-95 ${
                          deleteConfirmId === product.id
                            ? 'text-white bg-twinkle-rose px-2.5 py-1 rounded-lg'
                            : 'text-twinkle-rose hover:underline'
                        }`}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        {deleteConfirmId === product.id ? 'Confirm?' : 'Delete'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {pagination.totalPages > 1 && (
          <div className="px-6 py-4 border-t border-twinkle-mist/50 flex justify-between items-center">
            <p className="text-sm text-twinkle-ink/70 tabular-nums">
              Showing {((page - 1) * pagination.limit) + 1} to {Math.min(page * pagination.limit, pagination.total)} of {pagination.total} results
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setPage(page - 1)}
                disabled={page === 1}
                className="px-4 py-2 border border-twinkle-mist rounded-lg text-sm font-medium text-twinkle-ink/70 hover:bg-twinkle-sage/20 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98]"
              >
                Previous
              </button>
              <button
                onClick={() => setPage(page + 1)}
                disabled={page === pagination.totalPages}
                className="px-4 py-2 border border-twinkle-mist rounded-lg text-sm font-medium text-twinkle-ink/70 hover:bg-twinkle-sage/20 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98]"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {isFormOpen && (
        <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label={editingProduct ? 'Edit product' : 'Create product'}>
          <div className="absolute inset-0 bg-twinkle-ink/40" onClick={closeForm} aria-hidden="true" />
          <div className="absolute inset-y-0 right-0 w-full sm:max-w-lg bg-twinkle-canvas shadow-paper-lg overflow-y-auto">
            <div className="p-6">
              <div className="flex items-center justify-between mb-5">
                <h2 className="font-display text-xl font-semibold text-twinkle-ink">
                  {editingProduct ? 'Edit Product' : 'New Product'}
                </h2>
                <button
                  onClick={closeForm}
                  aria-label="Close product form"
                  className="p-2 rounded-xl text-twinkle-ink/60 hover:bg-twinkle-sage/20 hover:text-twinkle-ink transition-colors active:scale-95"
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="label-text" htmlFor="product-name">Product name</label>
                  <input
                    id="product-name"
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="input-field"
                    disabled={isUploadingImages}
                  />
                </div>

                <div>
                  <label className="label-text" htmlFor="product-description">Description</label>
                  <textarea
                    id="product-description"
                    required
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    rows={3}
                    className="input-field"
                    disabled={isUploadingImages}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="label-text" htmlFor="product-price">Price (LKR)</label>
                    <input
                      id="product-price"
                      type="number"
                      required
                      min="0"
                      step="0.01"
                      value={formData.price}
                      onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                      className="input-field tabular-nums"
                      disabled={isUploadingImages}
                    />
                  </div>
                  <div>
                    <label className="label-text" htmlFor="product-type">Type</label>
                    <select
                      id="product-type"
                      required
                      value={formData.productType}
                      onChange={(e) => setFormData({ ...formData, productType: e.target.value as 'card' | 'service' })}
                      className="input-field"
                      disabled={isUploadingImages}
                    >
                      <option value="card">Greeting card</option>
                      <option value="service">Rangoli service</option>
                    </select>
                  </div>
                </div>

                <ImageUpload
                  initialImages={existingImages}
                  onFilesChange={handleNewFilesChange}
                  onExistingImagesChange={handleExistingImagesChange}
                  maxImages={5}
                  multiple={true}
                  isUploading={isUploadingImages}
                  disabled={isUploadingImages}
                />

                <label className="flex items-center gap-2 text-sm text-twinkle-ink/70 cursor-pointer">
                  <input
                    type="checkbox"
                    id="isActive"
                    checked={formData.isActive}
                    onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                    className="w-4 h-4 accent-twinkle-rose"
                    disabled={isUploadingImages}
                  />
                  Active (visible on store)
                </label>

                <div className="flex gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={isUploadingImages}
                    className="btn-primary flex-1 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isUploadingImages
                      ? 'Uploading...'
                      : (editingProduct ? 'Update' : 'Create') + ' Product'
                    }
                  </button>
                  <button
                    type="button"
                    onClick={closeForm}
                    disabled={isUploadingImages}
                    className="btn-outline disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}

export default function AdminProductsPage() {
  return (
    <AdminRoute>
      <AdminProducts />
    </AdminRoute>
  );
}
