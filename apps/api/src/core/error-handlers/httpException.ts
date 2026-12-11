export class HttpException extends Error {
  public status: number;
  public key: string;
  public message: string;
  public params?: Record<string, unknown>;

  constructor(status: number, key: string, message?: string, params?: Record<string, unknown>) {
    super(message || key);
    this.status = status;
    this.key = key;
    this.message = message || key;
    this.params = params;
    this.name = 'HttpException';
  }
}
