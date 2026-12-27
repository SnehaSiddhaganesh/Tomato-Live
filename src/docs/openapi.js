const errorResponse = {
  type: 'object',
  required: ['success', 'error'],
  properties: {
    success: { type: 'boolean', enum: [false] },
    error: {
      type: 'object',
      required: ['code', 'message'],
      properties: {
        code: { type: 'string' },
        message: { type: 'string' },
        details: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              location: { type: 'string' },
              field: { type: 'string' },
              message: { type: 'string' },
            },
          },
        },
      },
    },
  },
};

const success = (data, extra = {}) => ({
  type: 'object',
  required: ['success', 'data'],
  properties: {
    success: { type: 'boolean', enum: [true] },
    data,
    ...extra,
  },
});

const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'Tomato Live API',
    version: '1.0.0',
    description:
      'Tomato Live REST API. JWT bearer authentication is used except for public, health and evaluation endpoints as noted.',
  },
  servers: [{ url: '/api', description: 'Tomato Live API' }],
  tags: [
    { name: 'Authentication' },
    { name: 'Orders' },
    { name: 'Riders' },
    { name: 'Payments' },
    { name: 'Support' },
    { name: 'Evaluation' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
    schemas: {
      ErrorResponse: errorResponse,
      PublicUser: {
        type: 'object',
        properties: {
          id: { type: 'integer', format: 'int64' },
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
          phone: { type: 'string' },
          role: { type: 'string', enum: ['CUSTOMER', 'RESTAURANT', 'RIDER', 'ADMIN'] },
          status: { type: 'string', enum: ['PENDING', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED'] },
        },
      },
      AuthSession: {
        type: 'object',
        required: ['user', 'accessToken', 'tokenType', 'expiresIn'],
        properties: {
          user: { $ref: '#/components/schemas/PublicUser' },
          accessToken: { type: 'string' },
          tokenType: { type: 'string', enum: ['Bearer'] },
          expiresIn: { type: 'integer' },
        },
      },
      OrderSummary: {
        type: 'object',
        required: ['id', 'status', 'total'],
        properties: {
          id: { type: 'integer', format: 'int64' },
          status: { type: 'string', enum: ['PLACED', 'ACCEPTED', 'REJECTED', 'READY', 'PICKED_UP', 'DELIVERED', 'CANCELLED'] },
          total: { type: 'string', example: '299.90' },
        },
      },
      OrderDetail: {
        type: 'object',
        properties: {
          id: { type: 'integer', format: 'int64' },
          customerId: { type: 'integer', format: 'int64' },
          restaurantId: { type: 'integer', format: 'int64' },
          riderId: { type: 'integer', format: 'int64', nullable: true },
          status: { type: 'string', enum: ['PLACED', 'ACCEPTED', 'REJECTED', 'READY', 'PICKED_UP', 'DELIVERED', 'CANCELLED'] },
          paymentStatus: { type: 'string', enum: ['PENDING', 'PAID', 'FAILED', 'REFUNDED'] },
          currency: { type: 'string', example: 'INR' },
          total: { type: 'string', example: '299.90' },
          deliveryAddress: { type: 'string', nullable: true },
          deliveryLatitude: { type: 'number', nullable: true },
          deliveryLongitude: { type: 'number', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                menuItemId: { type: 'integer', format: 'int64' },
                name: { type: 'string' },
                unitPrice: { type: 'string' },
                quantity: { type: 'integer' },
                lineTotal: { type: 'string' },
              },
            },
          },
          statusHistory: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                fromStatus: { type: 'string', nullable: true },
                toStatus: { type: 'string' },
                changedBy: { type: 'integer', format: 'int64', nullable: true },
                reason: { type: 'string', nullable: true },
                createdAt: { type: 'string', format: 'date-time' },
              },
            },
          },
        },
      },
      ETA: {
        type: 'object',
        required: ['estimate', 'label', 'status'],
        properties: {
          estimate: { type: 'boolean', enum: [true] },
          label: { type: 'string', enum: ['estimated'] },
          status: { type: 'string' },
          etaSeconds: { type: 'integer', nullable: true },
          distanceKm: { type: 'number', nullable: true },
          pickupDistanceKm: { type: 'number', nullable: true },
          deliveryDistanceKm: { type: 'number', nullable: true },
          preparationSeconds: { type: 'integer' },
        },
      },
      RiderLocation: {
        type: 'object',
        required: ['riderId', 'latitude', 'longitude', 'lastSeenAt'],
        properties: {
          riderId: { type: 'integer', format: 'int64' },
          latitude: { type: 'number' },
          longitude: { type: 'number' },
          lastSeenAt: { type: 'string', format: 'date-time' },
        },
      },
      PaymentDetail: {
        type: 'object',
        required: ['id', 'orderId', 'amount', 'currency', 'status', 'orderStatus', 'orderPaymentStatus', 'providerReference', 'createdAt', 'updatedAt', 'completedAt'],
        properties: {
          id: { type: 'integer', format: 'int64' },
          orderId: { type: 'integer', format: 'int64' },
          amount: { type: 'string', example: '299.90' },
          currency: { type: 'string', example: 'INR' },
          status: { type: 'string', enum: ['PENDING', 'SUCCEEDED', 'FAILED'] },
          orderStatus: { type: 'string' },
          orderPaymentStatus: { type: 'string', enum: ['PENDING', 'PAID', 'FAILED', 'REFUNDED'] },
          providerReference: { type: 'string' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
          completedAt: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      Offer: {
        type: 'object',
        required: ['offer_id', 'order_id'],
        properties: {
          offer_id: { type: 'string', format: 'uuid' },
          order_id: { type: 'string' },
        },
      },
    },
  },
  paths: {
    '/auth/register': {
      post: {
        tags: ['Authentication'],
        summary: 'Register a customer, restaurant or rider',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'email', 'phone', 'password', 'role'],
                properties: {
                  name: { type: 'string', maxLength: 100 },
                  email: { type: 'string', format: 'email' },
                  phone: { type: 'string', example: '+919800000001' },
                  password: { type: 'string', format: 'password' },
                  role: { type: 'string', enum: ['CUSTOMER', 'RESTAURANT', 'RIDER'] },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Registered', content: { 'application/json': { schema: success({ $ref: '#/components/schemas/AuthSession' }) } } },
          400: { description: 'Validation error', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          409: { description: 'Duplicate email or phone', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Authentication'],
        summary: 'Login with email or phone',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['password'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  phone: { type: 'string' },
                  password: { type: 'string', format: 'password', maxLength: 200 },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Authenticated', content: { 'application/json': { schema: success({ $ref: '#/components/schemas/AuthSession' }) } } },
          400: { description: 'Validation error', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          401: { description: 'Invalid credentials', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/orders': {
      post: {
        tags: ['Orders'],
        summary: 'Create an order',
        security: [{ bearerAuth: [] }],
        parameters: [{
          name: 'Idempotency-Key',
          in: 'header',
          required: true,
          description: 'Unique key, 1 to 128 URL-safe characters.',
          schema: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9._~-]{0,127}$' },
        }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['restaurantId', 'items'],
                properties: {
                  restaurantId: { type: 'integer', format: 'int64' },
                  items: {
                    type: 'array',
                    minItems: 1,
                    maxItems: 100,
                    items: {
                      type: 'object',
                      required: ['menuItemId', 'quantity'],
                      properties: {
                        menuItemId: { type: 'integer', format: 'int64' },
                        quantity: { type: 'integer', minimum: 1, maximum: 100 },
                      },
                    },
                  },
                  deliveryAddress: { type: 'string', maxLength: 500 },
                  deliveryLatitude: { type: 'number', minimum: -90, maximum: 90 },
                  deliveryLongitude: { type: 'number', minimum: -180, maximum: 180 },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Created', content: { 'application/json': { schema: success({ $ref: '#/components/schemas/OrderSummary' }) } } },
          400: { description: 'Validation error', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          401: { description: 'Authentication required', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          409: { description: 'Conflict or duplicate idempotency key', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/orders/{id}': {
      get: {
        tags: ['Orders'],
        summary: 'Track an order and read its status history',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } }],
        responses: {
          200: { description: 'Order tracking details', content: { 'application/json': { schema: success({ $ref: '#/components/schemas/OrderDetail' }) } } },
          403: { description: 'Forbidden', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          404: { description: 'Order not found', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/orders/{id}/status': {
      post: {
        tags: ['Orders'],
        summary: 'Change order status',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['status'],
                properties: {
                  status: { type: 'string', enum: ['ACCEPTED', 'REJECTED', 'READY', 'PICKED_UP', 'DELIVERED', 'CANCELLED'] },
                  reason: { type: 'string', maxLength: 255 },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Updated', content: { 'application/json': { schema: success({ type: 'object', properties: { id: { type: 'integer' }, status: { type: 'string' } } }) } } },
          409: { description: 'Illegal transition or payment state', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/riders/{id}/location': {
      post: {
        tags: ['Riders'],
        summary: 'Update rider GPS location',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['latitude', 'longitude'],
                properties: {
                  latitude: { type: 'number', minimum: -90, maximum: 90 },
                  longitude: { type: 'number', minimum: -180, maximum: 180 },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Location updated', content: { 'application/json': { schema: success({ $ref: '#/components/schemas/RiderLocation' }) } } },
          403: { description: 'Forbidden', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/riders/{id}/offers': {
      get: {
        tags: ['Riders'],
        summary: 'List active offers for a rider',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } }],
        responses: {
          200: {
            description: 'Active offers',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['offers'],
                  properties: { offers: { type: 'array', items: { $ref: '#/components/schemas/Offer' } } },
                },
              },
            },
          },
        },
      },
    },
    '/riders/{id}/offers/{offerId}/accept': {
      post: {
        tags: ['Riders'],
        summary: 'Accept a rider delivery offer',
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } },
          { name: 'offerId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          200: {
            description: 'Offer accepted',
            content: {
              'application/json': {
                schema: success({
                  type: 'object',
                  properties: {
                    offerId: { type: 'string', format: 'uuid' },
                    orderId: { type: 'integer', format: 'int64' },
                    riderId: { type: 'integer', format: 'int64' },
                  },
                }),
              },
            },
          },
          409: { description: 'Expired, already assigned or capacity unavailable', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/payments/order/{orderId}': {
      get: {
        tags: ['Payments'],
        summary: 'Get payment status for an order',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'orderId', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } }],
        responses: {
          200: { description: 'Payment details', content: { 'application/json': { schema: success({ $ref: '#/components/schemas/PaymentDetail' }) } } },
          403: { description: 'Forbidden', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/payments/webhook': {
      post: {
        tags: ['Payments'],
        summary: 'Process a signed mock payment webhook',
        description:
          'Requires x-signature in the form `t=<unix timestamp>,v1=<64 hex HMAC-SHA256>`. The signed payload is `<timestamp>.<exact raw JSON body>`, signed with WEBHOOK_SECRET. The timestamp must be within 300 seconds.',
        parameters: [{
          name: 'x-signature',
          in: 'header',
          required: true,
          schema: { type: 'string', pattern: '^t=\\d+,v1=[0-9a-fA-F]{64}$' },
        }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['id', 'type', 'data'],
                properties: {
                  id: { type: 'string', maxLength: 128 },
                  type: { type: 'string', enum: ['payment.succeeded', 'payment.failed'] },
                  data: {
                    type: 'object',
                    required: ['order_id', 'amount'],
                    properties: {
                      order_id: { type: 'string', pattern: '^[1-9]\\d*$' },
                      amount: { type: 'number', minimum: 0 },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Webhook processed', content: { 'application/json': { schema: success({ type: 'object', properties: { id: { type: 'string' }, status: { type: 'string' } } }) } } },
          401: { description: 'Invalid or stale signature', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          409: { description: 'Duplicate or conflicting event', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/support/ask': {
      post: {
        tags: ['Support'],
        summary: 'Ask the grounded AI support assistant',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['question'],
                properties: {
                  question: { type: 'string', minLength: 1, maxLength: 1000 },
                  orderId: { type: 'integer', format: 'int64' },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Grounded answer',
            content: {
              'application/json': {
                schema: success({
                  type: 'object',
                  required: ['answer', 'orderId', 'provider', 'toolCalls'],
                  properties: {
                    answer: { type: 'string' },
                    orderId: { type: 'integer', format: 'int64', nullable: true },
                    provider: { type: 'string' },
                    toolCalls: { type: 'array', items: { type: 'string' } },
                  },
                }),
              },
            },
          },
        },
      },
    },
    '/eval/actors': {
      post: {
        tags: ['Evaluation'],
        summary: 'Create evaluation actors',
        description: 'Available only when EVAL_ENABLED=true.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['riders', 'restaurants', 'customers', 'near', 'rider_capacity'],
                properties: {
                  riders: { type: 'integer', minimum: 1, maximum: 100 },
                  restaurants: { type: 'integer', minimum: 1, maximum: 20 },
                  customers: { type: 'integer', minimum: 1, maximum: 100 },
                  near: {
                    type: 'object',
                    required: ['lat', 'lng'],
                    properties: {
                      lat: { type: 'number', minimum: -90, maximum: 90 },
                      lng: { type: 'number', minimum: -180, maximum: 180 },
                    },
                  },
                  rider_capacity: { type: 'integer', minimum: 1, maximum: 100 },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Created actors',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['riders', 'restaurants', 'customers'],
                  properties: {
                    riders: {
                      type: 'array',
                      items: {
                        type: 'object',
                        required: ['id', 'token', 'capacity'],
                        properties: { id: { type: 'integer' }, token: { type: 'string' }, capacity: { type: 'integer' } },
                      },
                    },
                    restaurants: {
                      type: 'array',
                      items: {
                        type: 'object',
                        required: ['id', 'token'],
                        properties: { id: { type: 'integer' }, token: { type: 'string' } },
                      },
                    },
                    customers: {
                      type: 'array',
                      items: {
                        type: 'object',
                        required: ['id', 'token'],
                        properties: { id: { type: 'integer' }, token: { type: 'string' } },
                      },
                    },
                  },
                },
              },
            },
          },
          404: { description: 'Evaluation mode disabled', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
  },
  'x-socketio': {
    namespace: '/',
    authentication:
      'Set handshake.auth.token or Authorization: Bearer <token>. JWT must belong to an authorized order participant.',
    clientEvents: {
      'order.subscribe': {
        payload: { orderId: 'integer' },
        acknowledgement: { success: 'boolean', orderId: 'integer, on success', message: 'string, on failure' },
      },
      'order.unsubscribe': {
        payload: { orderId: 'integer' },
        acknowledgement: { success: true },
      },
    },
    serverEvents: {
      'order.status': {
        payload: { orderId: 'integer', status: 'order lifecycle status' },
      },
      'rider.location': {
        payload: {
          orderId: 'integer',
          riderId: 'integer',
          latitude: 'number',
          longitude: 'number',
          lastSeenAt: 'ISO 8601 timestamp',
        },
      },
      'order.eta': {
        payload: {
          orderId: 'integer',
          estimate: true,
          label: 'estimated',
          status: 'order lifecycle status',
          etaSeconds: 'integer or null',
          distanceKm: 'number or null',
          pickupDistanceKm: 'number or null',
          deliveryDistanceKm: 'number or null',
          preparationSeconds: 'integer',
        },
      },
    },
  },
};

module.exports = openapi;
