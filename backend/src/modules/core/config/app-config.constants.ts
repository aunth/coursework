import { Inject } from '@nestjs/common';

/** DI token for the validated, typed application config singleton. */
export const APP_CONFIG = Symbol('APP_CONFIG');

export const InjectAppConfig = (): ParameterDecorator => Inject(APP_CONFIG);
