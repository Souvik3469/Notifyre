import { plainToInstance } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsString,
  validateSync,
} from 'class-validator';

enum NodeEnv {
  Development = 'development',
  Production = 'production',
  Test = 'test',
}

enum NodeRole {
  Api = 'api',
  Worker = 'worker',
  All = 'all',
}

class EnvironmentVariables {
  @IsEnum(NodeEnv)
  NODE_ENV: NodeEnv = NodeEnv.Development;

  @IsEnum(NodeRole)
  NODE_ROLE: NodeRole = NodeRole.All;

  @IsNumber()
  API_PORT: number = 3001;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL: string = '';

  @IsString()
  @IsNotEmpty()
  REDIS_URL: string = '';

  @IsString()
  @IsNotEmpty()
  JWT_SECRET: string = '';

  @IsString()
  @IsNotEmpty()
  API_KEY_SECRET: string = '';

  @IsString()
  @IsNotEmpty()
  SESSION_SECRET: string = '';
}

export function validate(config: Record<string, unknown>) {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    throw new Error(errors.toString());
  }
  return validatedConfig;
}
