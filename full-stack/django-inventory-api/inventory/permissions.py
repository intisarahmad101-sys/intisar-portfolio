from rest_framework.permissions import SAFE_METHODS, BasePermission


class ReadAuthenticatedWriteStaff(BasePermission):
    """Any signed-in user can read; only staff can change stock or the catalogue."""

    message = "Your account can view stock but not change it. Ask a manager for staff access."

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        return request.method in SAFE_METHODS or request.user.is_staff
