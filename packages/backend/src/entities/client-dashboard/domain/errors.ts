export class ClientNotLinkedError extends Error {
  constructor(message = 'Authenticated user is not linked to a client') {
    super(message);
    this.name = 'ClientNotLinkedError';
  }
}

export class InvalidInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidInputError';
  }
}

export class FarmNotFoundError extends Error {
  constructor(message = 'Farm not found for client') {
    super(message);
    this.name = 'FarmNotFoundError';
  }
}
