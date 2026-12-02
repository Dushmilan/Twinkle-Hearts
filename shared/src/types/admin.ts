export interface AdminStats {
  totalOrders: number;
  totalRevenue: number;
  totalUsers: number;
  totalProducts: number;
  avgOrderValue: number;
  ordersByStatus: Record<string, number>;
  repeatCustomerRate: number;
  revenueSeries: Array<{
    date: string;
    revenue: number;
    orders: number;
    newUsers: number;
  }>;
  topProducts: Array<{
    productId: string;
    productName: string;
    units: number;
    revenue: number;
  }>;
  wishlistTop: Array<{
    productId: string;
    productName: string;
    saves: number;
  }>;
  recentOrders: Array<{
    id: string;
    total: number;
    status: string;
    customerName: string;
    user: { name: string | null; email: string };
    createdAt: string;
  }>;
}

export interface AdminOrderItem {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  price: number;
}

export interface AdminOrdersResponse {
  data: {
    orders: Array<{
      id: string;
      total: number;
      status: string;
      customerName: string;
      customerPhone: string;
      items: AdminOrderItem[];
      user: { name: string | null; email: string };
      createdAt: string;
    }>;
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  };
}

export interface AdminProductsResponse {
  data: {
    products: Array<{
      id: string;
      name: string;
      description: string;
      price: number;
      productType: 'card' | 'service';
      isActive: boolean;
      images: string[];
      createdAt: string;
    }>;
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  };
}

export interface AdminUsersResponse {
  data: {
    users: Array<{
      id: string;
      name: string | null;
      email: string;
      phone: string | null;
      role: string;
      createdAt: string;
      updatedAt: string;
      _count: {
        orders: number;
        addresses: number;
        wishlist: number;
      };
    }>;
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  };
}

export interface AdminOrderDetailResponse {
  success: boolean;
  data: {
    id: string;
    customerName: string;
    customerPhone: string;
    subtotal: number;
    tax: number;
    deliveryFee: number;
    total: number;
    status: string;
    deliverySpeed: string | null;
    deliveryAddress: string | null;
    sessionId: string | null;
    priceSnapshot: string;
    createdAt: string;
    updatedAt: string;
    items: AdminOrderItem[];
    user: {
      id: string;
      name: string | null;
      email: string;
      phone: string | null;
    };
  };
}

export interface UploadResponse {
  success: boolean;
  data: {
    urls: string[];
    count: number;
  };
};

export interface AdminAnalytics {
  funnel: Array<{ event: string; sessions: number; prevStepSessions?: number }>;
  sources: Array<{ source: string; sessions: number }>;
  products: Array<{
    productId: string;
    productName: string;
    views: number;
    cartAdds: number;
    wishlistAdds: number;
    unitsSold: number;
  }>;
  daily: Array<{ date: string; sessions: number; orders: number }>;
  approximate: boolean;
}

export interface UserOrdersResponse {
  success: boolean;
  data: {
    orders: Array<{
      id: string;
      total: number;
      customerName: string;
      status: string;
      items: Array<unknown>;
      createdAt: string;
    }>;
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  };
}
