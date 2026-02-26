import {
  CreateSavedViewInput,
  SavedView,
  SavedViewAccessDeniedError,
  SavedViewNotFoundError,
  SavedViewPayload,
  SavedViewScope,
  SavedViewStore,
  SavedViewStoreValidationError,
  UpdateSavedViewInput,
} from "../saved-view-store";

export interface SavedViewRouteScope extends SavedViewScope {
  actorUserId: string;
}

export interface CreateSavedViewRequest extends SavedViewRouteScope {
  name: string;
  payload: SavedViewPayload;
  setAsDefault?: boolean;
}

export interface UpdateSavedViewRequest extends SavedViewRouteScope {
  viewId: string;
  name?: string;
  payload?: SavedViewPayload;
}

export interface DeleteSavedViewRequest extends SavedViewRouteScope {
  viewId: string;
}

export interface SetDefaultViewRequest extends SavedViewRouteScope {
  viewId: string | null;
}

export interface LoadDefaultViewRequest extends SavedViewRouteScope {}

interface SavedViewRouteErrorPayload {
  code:
    | "SAVED_VIEW_FORBIDDEN"
    | "SAVED_VIEW_NOT_FOUND"
    | "SAVED_VIEW_VALIDATION_FAILED";
  message: string;
}

export interface SavedViewRouteSuccess<T> {
  ok: true;
  status: 200 | 201;
  data: T;
}

export interface SavedViewRouteError {
  ok: false;
  status: 400 | 403 | 404;
  error: SavedViewRouteErrorPayload;
}

export type SavedViewRouteResult<T> = SavedViewRouteSuccess<T> | SavedViewRouteError;

export interface SavedViewsRoutes {
  createSavedView(request: CreateSavedViewRequest): SavedViewRouteResult<SavedView>;
  listSavedViews(request: SavedViewRouteScope): SavedViewRouteResult<SavedView[]>;
  updateSavedView(request: UpdateSavedViewRequest): SavedViewRouteResult<SavedView>;
  deleteSavedView(request: DeleteSavedViewRequest): SavedViewRouteResult<{ deleted: true }>;
  setDefaultView(request: SetDefaultViewRequest): SavedViewRouteResult<SavedView | null>;
  loadDefaultView(request: LoadDefaultViewRequest): SavedViewRouteResult<SavedView | null>;
}

function mapStoreError(error: unknown): SavedViewRouteError {
  if (error instanceof SavedViewAccessDeniedError) {
    return {
      ok: false,
      status: 403,
      error: {
        code: "SAVED_VIEW_FORBIDDEN",
        message: error.message,
      },
    };
  }

  if (error instanceof SavedViewNotFoundError) {
    return {
      ok: false,
      status: 404,
      error: {
        code: "SAVED_VIEW_NOT_FOUND",
        message: error.message,
      },
    };
  }

  if (error instanceof SavedViewStoreValidationError) {
    return {
      ok: false,
      status: 400,
      error: {
        code: "SAVED_VIEW_VALIDATION_FAILED",
        message: error.message,
      },
    };
  }

  throw error;
}

function enforceActorOwnership(scope: SavedViewRouteScope): SavedViewRouteError | null {
  if (scope.actorUserId !== scope.userId) {
    return {
      ok: false,
      status: 403,
      error: {
        code: "SAVED_VIEW_FORBIDDEN",
        message: "cross-user saved-view access is not allowed in this phase",
      },
    };
  }
  return null;
}

function toCreateInput(request: CreateSavedViewRequest): CreateSavedViewInput {
  return {
    tenantId: request.tenantId,
    userId: request.userId,
    name: request.name,
    payload: request.payload,
    setAsDefault: request.setAsDefault,
  };
}

function toUpdateInput(request: UpdateSavedViewRequest): UpdateSavedViewInput {
  return {
    tenantId: request.tenantId,
    userId: request.userId,
    viewId: request.viewId,
    name: request.name,
    payload: request.payload,
  };
}

export function registerSavedViewRoutes(store: SavedViewStore): SavedViewsRoutes {
  return {
    createSavedView(request: CreateSavedViewRequest): SavedViewRouteResult<SavedView> {
      const forbidden = enforceActorOwnership(request);
      if (forbidden) {
        return forbidden;
      }

      try {
        return {
          ok: true,
          status: 201,
          data: store.createPersonalView(toCreateInput(request)),
        };
      } catch (error) {
        return mapStoreError(error);
      }
    },

    listSavedViews(request: SavedViewRouteScope): SavedViewRouteResult<SavedView[]> {
      const forbidden = enforceActorOwnership(request);
      if (forbidden) {
        return forbidden;
      }

      return {
        ok: true,
        status: 200,
        data: store.listPersonalViews({
          tenantId: request.tenantId,
          userId: request.userId,
        }),
      };
    },

    updateSavedView(request: UpdateSavedViewRequest): SavedViewRouteResult<SavedView> {
      const forbidden = enforceActorOwnership(request);
      if (forbidden) {
        return forbidden;
      }

      try {
        return {
          ok: true,
          status: 200,
          data: store.updatePersonalView(toUpdateInput(request)),
        };
      } catch (error) {
        return mapStoreError(error);
      }
    },

    deleteSavedView(request: DeleteSavedViewRequest): SavedViewRouteResult<{ deleted: true }> {
      const forbidden = enforceActorOwnership(request);
      if (forbidden) {
        return forbidden;
      }

      try {
        store.deletePersonalView(
          {
            tenantId: request.tenantId,
            userId: request.userId,
          },
          request.viewId,
        );
        return {
          ok: true,
          status: 200,
          data: { deleted: true },
        };
      } catch (error) {
        return mapStoreError(error);
      }
    },

    setDefaultView(request: SetDefaultViewRequest): SavedViewRouteResult<SavedView | null> {
      const forbidden = enforceActorOwnership(request);
      if (forbidden) {
        return forbidden;
      }

      try {
        return {
          ok: true,
          status: 200,
          data: store.setPersonalDefault(
            {
              tenantId: request.tenantId,
              userId: request.userId,
            },
            request.viewId,
          ),
        };
      } catch (error) {
        return mapStoreError(error);
      }
    },

    loadDefaultView(request: LoadDefaultViewRequest): SavedViewRouteResult<SavedView | null> {
      const forbidden = enforceActorOwnership(request);
      if (forbidden) {
        return forbidden;
      }

      return {
        ok: true,
        status: 200,
        data: store.loadDefaultView({
          tenantId: request.tenantId,
          userId: request.userId,
        }),
      };
    },
  };
}
