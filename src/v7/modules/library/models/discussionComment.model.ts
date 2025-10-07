import mongoose, { HydratedDocument, InferSchemaType, Schema } from "mongoose";

const DiscussionCommentSchema: Schema = new Schema(
  {
    comment: {
      type: String,
      required: true,
    },
    upvotes: {
      type: Number,
    },
    downvotes: {
      type: Number,
    },
    replies: [
      {
        type: Schema.Types.ObjectId,
        ref: 'discussionComment',
      },
    ],
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'profile',
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

export type DiscussionCommentT = HydratedDocument<InferSchemaType<typeof DiscussionCommentSchema>>;

const DiscussionCommentModel = mongoose.models.discussionComment || mongoose.model("discussionComment", DiscussionCommentSchema);

export default DiscussionCommentModel;