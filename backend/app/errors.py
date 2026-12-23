import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError
from starlette.exceptions import HTTPException

log = logging.getLogger("perlink")


class APIError(Exception):
    def __init__(self, status: int, code: str, message: str, details=None, headers=None):
        self.status, self.code, self.message = status, code, message
        self.details, self.headers = details, headers


def body(code: str, message: str, details=None) -> dict:
    return {"error": {"code": code, "message": message, "details": details}}


def register(app: FastAPI) -> None:
    @app.exception_handler(APIError)
    async def api_error(_: Request, e: APIError):
        return JSONResponse(body(e.code, e.message, e.details), e.status, headers=e.headers)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, e: RequestValidationError):
        # Deliberately omit the submitted values: they may contain passwords.
        details = [{"field": ".".join(str(p) for p in err["loc"][1:]),
                    "message": err["msg"].removeprefix("Value error, ")} for err in e.errors()]
        first = details[0] if details else {"field": "", "message": "Invalid request"}
        message = f"{first['field']}: {first['message']}" if first["field"] else first["message"]
        return JSONResponse(body("validation_error", message, details), 422)

    @app.exception_handler(HTTPException)
    async def http_error(_: Request, e: HTTPException):
        return JSONResponse(body("http_error", str(e.detail)), e.status_code)

    @app.exception_handler(IntegrityError)
    async def conflict(_: Request, __: IntegrityError):
        return JSONResponse(body("conflict", "That value is already in use."), 409)

    @app.exception_handler(Exception)
    async def unhandled(request: Request, e: Exception):
        # Type only: exception messages can carry SQL parameters.
        log.error("Unhandled %s on %s %s", type(e).__name__, request.method, request.url.path)
        return JSONResponse(body("server_error", "Something went wrong."), 500)
