import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model } from 'mongoose';
import type {
  UserName,
  UsersRepository,
} from '../domain/interfaces/users.repository.interface';
import { User, UserDocument } from './schemas/user.schema';

export class UsersMongooseRepository implements UsersRepository {
  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
  ) {}

  async findAll(): Promise<User[]> {
    return this.userModel.find().lean().exec();
  }

  async findById(id: string): Promise<User | null> {
    return this.userModel.findById(id).lean().exec();
  }

  async findNamesByIds(ids: string[]): Promise<UserName[]> {
    const users = await this.userModel
      .find({ _id: { $in: ids.filter((id) => isValidObjectId(id)) } })
      .select('name')
      .lean()
      .exec();
    return users.map((user) => ({ id: String(user._id), name: user.name }));
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.userModel.findOne({ email }).lean().exec();
  }

  async create(data: {
    name: string;
    email: string;
    passwordHash: string;
    role: string;
  }): Promise<User> {
    const created = new this.userModel(data);
    return created.save();
  }

  async update(
    id: string,
    updateData: Partial<{
      name: string;
      email: string;
      role: string;
      avatarUrl: string;
      bio: string;
      active: boolean;
    }>,
  ): Promise<User | null> {
    return this.userModel
      .findByIdAndUpdate(id, updateData, { new: true })
      .lean()
      .exec();
  }
}
