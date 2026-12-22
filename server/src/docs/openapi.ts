const errorResponse = (description: string) => ({
  description,
  content: {
    'application/json': { schema: { $ref: '#/components/schemas/Error' } },
  },
});

const jsonResponse = (description: string, schema: Record<string, unknown>) => ({
  description,
  content: { 'application/json': { schema } },
});

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

const pathId = {
  name: 'id',
  in: 'path',
  required: true,
  schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
  description: 'MongoDB ObjectId',
};

const bearer = [{ bearerAuth: [] }, { cookieAuth: [] }];

const providerSecurity = [{ bearerAuth: [] }, { cookieAuth: [] }];

const validation = errorResponse('Validation failed');
const unauthorized = errorResponse('Not signed in, or the session is invalid');
const forbidden = errorResponse('Signed in, but the account role cannot perform this action');
const notFound = errorResponse('Resource not found, or not visible to this account');

export const openapiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'ZeroClash API',
    version: '1.0.0',
    description:
      'Appointment booking without double-bookings. Providers publish weekly availability; customers book, reschedule, and cancel appointments. A partial unique MongoDB index guarantees one confirmed booking per provider per slot.',
  },
  servers: [{ url: '/', description: 'Current host' }],
  tags: [
    { name: 'Health', description: 'Service and database readiness' },
    { name: 'Auth', description: 'Register, sign in, sign out, and current account' },
    { name: 'Providers', description: 'Public provider directory and provider workspace' },
    { name: 'Slots', description: 'Bookable times generated from provider availability' },
    { name: 'Bookings', description: 'Customer bookings and their lifecycle' },
    { name: 'Internal', description: 'Optional scheduler trigger' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Paste the token returned by login or register.',
      },
      cookieAuth: {
        type: 'apiKey',
        in: 'cookie',
        name: 'zc_session',
        description: 'HttpOnly session cookie set by login and register. Used by the web app.',
      },
    },
    schemas: {
      Error: {
        type: 'object',
        required: ['error'],
        properties: {
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: {
              code: { type: 'string', example: 'SLOT_UNAVAILABLE' },
              message: { type: 'string', example: 'That time was just taken. Please choose another slot.' },
              details: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { path: { type: 'string' }, message: { type: 'string' } },
                },
              },
            },
          },
        },
      },
      Role: { type: 'string', enum: ['customer', 'provider'] },
      User: {
        type: 'object',
        required: ['id', 'name', 'email', 'role'],
        properties: {
          id: { type: 'string', example: '6763f1c2a1b2c3d4e5f60718' },
          name: { type: 'string', example: 'Riya Sharma' },
          email: { type: 'string', format: 'email', example: 'customer@zeroclash.dev' },
          role: ref('Role'),
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      RegisterRequest: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'email', 'password', 'role'],
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 80, example: 'Riya Sharma' },
          email: { type: 'string', format: 'email', example: 'riya@example.com' },
          password: { type: 'string', format: 'password', minLength: 8, maxLength: 72 },
          role: ref('Role'),
        },
      },
      LoginRequest: {
        type: 'object',
        additionalProperties: false,
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email' },
          password: { type: 'string', format: 'password' },
        },
      },
      AuthResponse: {
        type: 'object',
        required: ['user', 'token'],
        properties: {
          user: ref('User'),
          token: { type: 'string', description: 'JWT. Also set as an HttpOnly cookie.' },
        },
      },
      MeResponse: {
        type: 'object',
        properties: { user: ref('User') },
      },
      AvailabilityWindow: {
        type: 'object',
        additionalProperties: false,
        required: ['dayOfWeek', 'startMinute', 'endMinute'],
        properties: {
          dayOfWeek: { type: 'integer', minimum: 0, maximum: 6, description: '0 = Sunday … 6 = Saturday' },
          startMinute: { type: 'integer', minimum: 0, maximum: 1439, description: 'Minutes from local midnight', example: 540 },
          endMinute: { type: 'integer', minimum: 1, maximum: 1440, example: 1020 },
        },
      },
      ProviderPublic: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          specialty: { type: 'string' },
          bio: { type: 'string' },
          timezone: { type: 'string', example: 'Asia/Kolkata' },
          slotDurationMinutes: { type: 'integer', example: 30 },
          bufferMinutes: { type: 'integer', example: 5 },
        },
      },
      ProviderProfile: {
        allOf: [
          ref('ProviderPublic'),
          {
            type: 'object',
            properties: {
              userId: { type: 'string' },
              email: { type: 'string', format: 'email' },
              minNoticeMinutes: { type: 'integer', example: 60 },
              weeklyAvailability: { type: 'array', items: ref('AvailabilityWindow') },
              gridLocked: {
                type: 'boolean',
                description: 'True while an upcoming confirmed booking prevents changing duration, buffer, or timezone.',
              },
              profileComplete: {
                type: 'boolean',
                description: 'True once specialty and at least one availability window are set.',
              },
            },
          },
        ],
      },
      UpdateProfileRequest: {
        type: 'object',
        additionalProperties: false,
        required: [
          'specialty',
          'bio',
          'timezone',
          'slotDurationMinutes',
          'bufferMinutes',
          'minNoticeMinutes',
        ],
        properties: {
          specialty: { type: 'string', minLength: 2, maxLength: 80, example: 'Cardiologist' },
          bio: { type: 'string', maxLength: 600 },
          timezone: { type: 'string', example: 'Asia/Kolkata' },
          slotDurationMinutes: { type: 'integer', minimum: 5, maximum: 240, example: 30 },
          bufferMinutes: { type: 'integer', minimum: 0, maximum: 120, example: 5 },
          minNoticeMinutes: { type: 'integer', minimum: 0, maximum: 10080, example: 60 },
        },
      },
      UpdateAvailabilityRequest: {
        type: 'object',
        additionalProperties: false,
        required: ['weeklyAvailability'],
        properties: {
          weeklyAvailability: { type: 'array', items: ref('AvailabilityWindow') },
        },
      },
      ProvidersListResponse: {
        type: 'object',
        properties: {
          items: { type: 'array', items: ref('ProviderPublic') },
          pagination: ref('Pagination'),
        },
      },
      ProviderResponse: {
        type: 'object',
        properties: { provider: ref('ProviderPublic') },
      },
      ProfileResponse: {
        type: 'object',
        properties: { profile: ref('ProviderProfile') },
      },
      Pagination: {
        type: 'object',
        properties: {
          page: { type: 'integer', example: 1 },
          limit: { type: 'integer', example: 12 },
          total: { type: 'integer', example: 3 },
          totalPages: { type: 'integer', example: 1 },
        },
      },
      Slot: {
        type: 'object',
        properties: {
          startsAt: { type: 'string', format: 'date-time' },
          endsAt: { type: 'string', format: 'date-time' },
          time: { type: 'string', example: '10:30', description: 'Provider-local start time' },
          endTime: { type: 'string', example: '11:00', description: 'Provider-local end time' },
        },
      },
      SlotDay: {
        type: 'object',
        properties: {
          date: { type: 'string', example: '2026-12-23', description: 'Provider-local calendar date' },
          slots: { type: 'array', items: ref('Slot') },
        },
      },
      SlotsResponse: {
        type: 'object',
        properties: {
          providerId: { type: 'string' },
          timezone: { type: 'string' },
          durationMinutes: { type: 'integer' },
          bufferMinutes: { type: 'integer' },
          from: { type: 'string', format: 'date-time' },
          to: { type: 'string', format: 'date-time' },
          days: { type: 'array', items: ref('SlotDay') },
        },
      },
      BookingStatus: { type: 'string', enum: ['confirmed', 'cancelled', 'completed'] },
      BookingProvider: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          specialty: { type: 'string' },
          timezone: { type: 'string' },
          slotDurationMinutes: { type: 'integer' },
        },
      },
      BookingCustomer: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
        },
      },
      Booking: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          startsAt: { type: 'string', format: 'date-time' },
          endsAt: { type: 'string', format: 'date-time' },
          status: ref('BookingStatus'),
          providerTimezone: { type: 'string' },
          provider: ref('BookingProvider'),
          customer: { allOf: [ref('BookingCustomer')], description: 'Only included when a provider views the booking.' },
          canModify: { type: 'boolean', description: 'True when confirmed and the start time is still in the future.' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
          cancelledAt: { type: 'string', format: 'date-time', nullable: true },
          cancellationReason: { type: 'string', nullable: true },
          reminderSentAt: { type: 'string', format: 'date-time', nullable: true },
          completedAt: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      BookingResponse: {
        type: 'object',
        properties: { booking: ref('Booking') },
      },
      BookingsListResponse: {
        type: 'object',
        properties: {
          items: { type: 'array', items: ref('Booking') },
          pagination: ref('Pagination'),
        },
      },
      CreateBookingRequest: {
        type: 'object',
        additionalProperties: false,
        required: ['providerId', 'startsAt'],
        properties: {
          providerId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
          startsAt: { type: 'string', format: 'date-time', description: 'Exact slot start from GET /providers/{id}/slots' },
        },
      },
      RescheduleRequest: {
        type: 'object',
        additionalProperties: false,
        required: ['startsAt'],
        properties: { startsAt: { type: 'string', format: 'date-time' } },
      },
      CancelRequest: {
        type: 'object',
        additionalProperties: false,
        properties: { reason: { type: 'string', maxLength: 300 } },
      },
      HealthResponse: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['ok', 'degraded'] },
          database: { type: 'string', enum: ['connected', 'disconnected'] },
          timestamp: { type: 'string', format: 'date-time' },
        },
      },
      LifecycleResponse: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          completed: { type: 'integer' },
          remindersSent: { type: 'integer' },
          remindersFailed: { type: 'integer' },
          skipped: { type: 'boolean' },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        tags: ['Health'],
        summary: 'Health check',
        responses: {
          200: jsonResponse('Service and database are ready', ref('HealthResponse')),
          503: jsonResponse('Database is not connected', ref('HealthResponse')),
        },
      },
    },
    '/api/v1/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Create a customer or provider account',
        description: 'Provider accounts automatically receive an empty provider profile. Sets the HttpOnly session cookie and returns a bearer token.',
        requestBody: { required: true, content: { 'application/json': { schema: ref('RegisterRequest') } } },
        responses: {
          201: jsonResponse('Account created', ref('AuthResponse')),
          400: validation,
          409: errorResponse('An account with this email already exists'),
        },
      },
    },
    '/api/v1/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Sign in',
        requestBody: { required: true, content: { 'application/json': { schema: ref('LoginRequest') } } },
        responses: {
          200: jsonResponse('Signed in', ref('AuthResponse')),
          400: validation,
          401: errorResponse('Email or password is incorrect'),
        },
      },
    },
    '/api/v1/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Clear the session cookie',
        responses: { 204: { description: 'Cookie cleared' } },
      },
    },
    '/api/v1/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Get the signed-in account',
        security: bearer,
        responses: { 200: jsonResponse('Current account', ref('MeResponse')), 401: unauthorized },
      },
    },
    '/api/v1/providers': {
      get: {
        tags: ['Providers'],
        summary: 'List bookable providers',
        description: 'Only providers with a specialty and at least one availability window are listed.',
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 12 } },
        ],
        responses: { 200: jsonResponse('Provider directory', ref('ProvidersListResponse')), 400: validation },
      },
    },
    '/api/v1/providers/{id}': {
      get: {
        tags: ['Providers'],
        summary: 'Get a public provider profile',
        parameters: [pathId],
        responses: { 200: jsonResponse('Provider', ref('ProviderResponse')), 404: notFound },
      },
    },
    '/api/v1/providers/{id}/slots': {
      get: {
        tags: ['Slots'],
        summary: 'List open slots grouped by provider-local day',
        description: 'Defaults to the next 14 days. Ranges are capped at 31 days. Occupied, past, and minimum-notice slots are omitted.',
        parameters: [
          pathId,
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date-time' }, description: 'Inclusive start, defaults to now' },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date-time' }, description: 'Exclusive end, defaults to from + 14 days' },
        ],
        responses: {
          200: jsonResponse('Open slots', ref('SlotsResponse')),
          400: errorResponse('Invalid date range'),
          404: notFound,
        },
      },
    },
    '/api/v1/providers/me/profile': {
      get: {
        tags: ['Providers'],
        summary: 'Get the signed-in provider’s profile',
        security: providerSecurity,
        responses: {
          200: jsonResponse('Provider profile', ref('ProfileResponse')),
          401: unauthorized,
          403: forbidden,
        },
      },
      put: {
        tags: ['Providers'],
        summary: 'Update profile and grid settings',
        description: 'Duration, buffer, and timezone are rejected with 409 while the provider has a confirmed booking that has not ended. Weekly availability is updated through the separate availability endpoint.',
        security: providerSecurity,
        requestBody: { required: true, content: { 'application/json': { schema: ref('UpdateProfileRequest') } } },
        responses: {
          200: jsonResponse('Profile updated', ref('ProfileResponse')),
          400: validation,
          401: unauthorized,
          403: forbidden,
          409: errorResponse('PROFILE_LOCKED: grid settings are locked by upcoming bookings'),
        },
      },
    },
    '/api/v1/providers/me/availability': {
      get: {
        tags: ['Providers'],
        summary: 'Get weekly availability',
        security: providerSecurity,
        responses: {
          200: jsonResponse('Weekly availability', {
            type: 'object',
            properties: {
              timezone: { type: 'string' },
              weeklyAvailability: { type: 'array', items: ref('AvailabilityWindow') },
            },
          }),
          401: unauthorized,
          403: forbidden,
        },
      },
      put: {
        tags: ['Providers'],
        summary: 'Replace weekly availability',
        description: 'Windows on the same day may touch but cannot overlap. Removing all windows hides the provider from the public directory.',
        security: providerSecurity,
        requestBody: { required: true, content: { 'application/json': { schema: ref('UpdateAvailabilityRequest') } } },
        responses: {
          200: jsonResponse('Availability updated', ref('ProfileResponse')),
          400: validation,
          401: unauthorized,
          403: forbidden,
        },
      },
    },
    '/api/v1/bookings': {
      get: {
        tags: ['Bookings'],
        summary: 'List bookings for the signed-in account',
        description: 'Customers see their bookings. Providers see bookings made with them, including customer name and email.',
        security: bearer,
        parameters: [
          { name: 'scope', in: 'query', schema: { type: 'string', enum: ['upcoming', 'past', 'cancelled', 'all'], default: 'all' } },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 20 } },
        ],
        responses: { 200: jsonResponse('Bookings', ref('BookingsListResponse')), 400: validation, 401: unauthorized },
      },
      post: {
        tags: ['Bookings'],
        summary: 'Book an open slot',
        description: 'Customers only. The slot must be on the provider’s current grid. The partial unique index resolves simultaneous requests: one wins, the rest receive 409 SLOT_UNAVAILABLE.',
        security: bearer,
        requestBody: { required: true, content: { 'application/json': { schema: ref('CreateBookingRequest') } } },
        responses: {
          201: jsonResponse('Booking confirmed', ref('BookingResponse')),
          400: validation,
          401: unauthorized,
          403: forbidden,
          404: errorResponse('Provider not found'),
          409: errorResponse('SLOT_UNAVAILABLE: another confirmed booking owns this slot'),
          422: errorResponse('SLOT_NOT_AVAILABLE: time is outside availability, off-grid, or inside the notice period'),
        },
      },
    },
    '/api/v1/bookings/{id}': {
      get: {
        tags: ['Bookings'],
        summary: 'Get one booking',
        description: 'Only the booking’s customer or provider can view it; others receive 404.',
        security: bearer,
        parameters: [pathId],
        responses: { 200: jsonResponse('Booking', ref('BookingResponse')), 401: unauthorized, 404: notFound },
      },
    },
    '/api/v1/bookings/{id}/cancel': {
      patch: {
        tags: ['Bookings'],
        summary: 'Cancel an upcoming booking',
        description: 'Customers only, and only before the start time. Cancelling releases the slot for other customers.',
        security: bearer,
        parameters: [pathId],
        requestBody: { required: false, content: { 'application/json': { schema: ref('CancelRequest') } } },
        responses: {
          200: jsonResponse('Booking cancelled', ref('BookingResponse')),
          400: validation,
          401: unauthorized,
          403: forbidden,
          404: notFound,
          409: errorResponse('Already cancelled, already started, or otherwise not modifiable'),
        },
      },
    },
    '/api/v1/bookings/{id}/reschedule': {
      patch: {
        tags: ['Bookings'],
        summary: 'Move an upcoming booking to another open slot',
        description: 'Customers only. The update is atomic: if the new slot is taken the original booking is unchanged and 409 SLOT_UNAVAILABLE is returned.',
        security: bearer,
        parameters: [pathId],
        requestBody: { required: true, content: { 'application/json': { schema: ref('RescheduleRequest') } } },
        responses: {
          200: jsonResponse('Booking rescheduled', ref('BookingResponse')),
          400: validation,
          401: unauthorized,
          403: forbidden,
          404: notFound,
          409: errorResponse('SLOT_UNAVAILABLE or booking is no longer modifiable'),
          422: errorResponse('SLOT_NOT_AVAILABLE: new time is not offered'),
        },
      },
    },
    '/api/v1/internal/jobs/lifecycle': {
      post: {
        tags: ['Internal'],
        summary: 'Run the completion and reminder job once',
        description: 'Available only when CRON_SECRET is configured. Send the secret in the x-cron-secret header. Intended for a free external scheduler on hosts where in-process cron may sleep.',
        parameters: [
          { name: 'x-cron-secret', in: 'header', required: true, schema: { type: 'string' } },
        ],
        responses: {
          200: jsonResponse('Job result', ref('LifecycleResponse')),
          401: errorResponse('Missing or incorrect cron secret'),
          404: errorResponse('Endpoint disabled because CRON_SECRET is not configured'),
        },
      },
    },
  },
};
