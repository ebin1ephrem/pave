// A refusal the pave function answers with its own message and HTTP status (400 unless given).

export class Refused extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}
